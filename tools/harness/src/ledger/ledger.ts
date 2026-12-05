import {
  nodeArchiveFiles,
  type ArchiveFiles,
  type Clock,
  type FileSystem,
  type IdSource,
} from "../runtime/index.js";
import {
  ARCHIVED_KINDS,
  cutoffMs,
  type ArchiveEntry,
} from "./archive-format.js";
import {
  decodeArchiveLine,
  latestArchive,
  stableRead,
  type Located,
} from "./archive-store.js";
import { ArchiveError } from "./archive-error.js";
import { withAppendLock } from "./append-lock.js";
import { history, type Placed } from "./history.js";
import { parseStoredLine } from "./stored-line.js";
import {
  SCHEMA_VERSION,
  parseEvent,
  type EventInput,
  type Kind,
  type LedgerEvent,
  type Source,
} from "./schema.js";

export const DEFAULT_LEDGER = ".kore/state/ledger.jsonl";

export type RecordResult =
  | { ok: true; event: LedgerEvent }
  | { ok: false; field: string; message: string };

export interface ListFilter {
  session?: string;
  pane?: string;
  idea?: string;
  source?: Source;
  kind?: Kind;
  since?: string;
  until?: string;
}

export interface ListResult {
  events: LedgerEvent[];
  skipped: number;
}

export type LedgerLine = { event: LedgerEvent } | { skipped: true };

export class Ledger {
  constructor(
    private readonly fs: FileSystem,
    private readonly clock: Clock,
    private readonly ids: IdSource,
    readonly path: string,
    private readonly archives: ArchiveFiles = nodeArchiveFiles,
  ) {}

  async record(input: unknown): Promise<RecordResult> {
    const parsed = parseEvent(input, "input");
    if (!parsed.ok) {
      return parsed;
    }
    const given = parsed.event as EventInput;
    const event: LedgerEvent = {
      ...given,
      schema: SCHEMA_VERSION,
      id: given.id ?? this.ids.next(),
      recordedAt: this.clock.now().toISOString(),
    };
    const line = `${JSON.stringify(event)}\n`;
    await withAppendLock(this.fs, this.clock, this.path, () =>
      this.fs.appendFile(this.path, line),
    );
    return { ok: true, event };
  }

  async *stream(filter: ListFilter): AsyncIterable<LedgerLine> {
    const archive = await this.archiveFor(filter);
    const archived = archive === undefined ? none() : this.archived(archive);
    try {
      for await (const slot of history(archived, this.live())) {
        if (slot.from === "live") {
          const line = lineOf(slot.line, filter);
          if (line !== undefined) {
            yield line;
          }
        } else if (mayMatch(slot.item, filter)) {
          const line = lineOf(slot.item.line, filter);
          if (line !== undefined) {
            yield line;
          }
        }
      }
    } catch (error) {
      if (
        archive !== undefined &&
        error instanceof ArchiveError &&
        !error.message.includes(archive.path)
      ) {
        throw new ArchiveError(`${archive.path}: ${error.message}`);
      }
      throw error;
    }
  }

  async list(filter: ListFilter): Promise<ListResult> {
    return stableRead(this.fs, this.clock, this.path, async () => {
      const events: LedgerEvent[] = [];
      let skipped = 0;
      for await (const line of this.stream(filter)) {
        if ("skipped" in line) {
          skipped += 1;
        } else {
          events.push(line.event);
        }
      }
      return { events, skipped };
    });
  }

  private async *live(): AsyncIterable<string> {
    try {
      yield* this.fs.readLines(this.path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  private async *archived(
    archive: Located,
  ): AsyncIterable<Placed<ArchiveEntry>> {
    for await (const text of this.archives.gunzipLines(archive.path)) {
      const entry = decodeArchiveLine(archive.path, text);
      yield { position: entry.g, item: entry };
    }
  }

  private async archiveFor(filter: ListFilter): Promise<Located | undefined> {
    if (filter.kind !== undefined && !ARCHIVED_KINDS.includes(filter.kind)) {
      return undefined;
    }
    const latest = await latestArchive(this.fs, this.path);
    if (latest === undefined) {
      return undefined;
    }
    if (
      filter.since !== undefined &&
      Date.parse(filter.since) >= cutoffMs(latest.date)
    ) {
      return undefined;
    }
    return latest;
  }
}

async function* none(): AsyncIterable<Placed<ArchiveEntry>> {}

function lineOf(text: string, filter: ListFilter): LedgerLine | undefined {
  const event = parseStoredLine(text);
  if (event === undefined) {
    return { skipped: true };
  }
  return matches(event, filter) ? { event } : undefined;
}

function mayMatch(entry: ArchiveEntry, filter: ListFilter): boolean {
  const at = Date.parse(entry.occurredAt);
  return (
    (filter.kind === undefined || entry.kind === filter.kind) &&
    (filter.since === undefined || at >= Date.parse(filter.since)) &&
    (filter.until === undefined || at < Date.parse(filter.until))
  );
}

function matches(event: LedgerEvent, filter: ListFilter): boolean {
  return (
    (filter.session === undefined || event.session === filter.session) &&
    (filter.pane === undefined || event.pane === filter.pane) &&
    (filter.idea === undefined || event.idea === filter.idea) &&
    (filter.source === undefined || event.source === filter.source) &&
    (filter.kind === undefined || event.kind === filter.kind) &&
    (filter.since === undefined ||
      Date.parse(event.occurredAt) >= Date.parse(filter.since)) &&
    (filter.until === undefined ||
      Date.parse(event.occurredAt) < Date.parse(filter.until))
  );
}
