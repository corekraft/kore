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

const STAGE_CHANGED = "flag.stage-changed";
const CHANGE_ROW = /^[\w.:/#@-]{1,100}$/;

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

export class LedgerPin {
  private kept: string[] | undefined;

  constructor(
    private readonly fs: FileSystem,
    private readonly clock: Clock,
    private readonly path: string,
  ) {}

  async lines(): Promise<readonly string[]> {
    this.kept ??= await stableRead(this.fs, this.clock, this.path, () =>
      this.readAll(),
    );
    return this.kept;
  }

  keep(line: string): void {
    this.kept?.push(line);
  }

  private async readAll(): Promise<string[]> {
    const lines: string[] = [];
    try {
      for await (const line of this.fs.readLines(this.path)) {
        lines.push(line);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
    return lines;
  }
}

export interface LedgerOptions {
  archives?: ArchiveFiles;
  pin?: LedgerPin;
}

export class Ledger {
  private readonly archives: ArchiveFiles;
  private readonly pin: LedgerPin | undefined;

  constructor(
    private readonly fs: FileSystem,
    private readonly clock: Clock,
    private readonly ids: IdSource,
    readonly path: string,
    options: LedgerOptions = {},
  ) {
    this.archives = options.archives ?? nodeArchiveFiles;
    this.pin = options.pin;
  }

  async record(input: unknown): Promise<RecordResult> {
    return withAppendLock(this.fs, this.clock, this.path, () =>
      this.appendRecord(input),
    );
  }

  async recordStageChanged(changeRow: string): Promise<RecordResult> {
    if (!CHANGE_ROW.test(changeRow)) {
      return {
        ok: false,
        field: "label",
        message: `The flag.stage-changed event for change row "${changeRow}" is refused: a change row id is 1-100 letters, digits or . _ : / # @ -. Use the id that the flag service answers with.`,
      };
    }
    const id = `${STAGE_CHANGED}:${changeRow}`;
    return withAppendLock(this.fs, this.clock, this.path, async () => {
      const { events } = await this.list({ kind: STAGE_CHANGED });
      const written = events.find((event) => event.id === id);
      if (written !== undefined) {
        return { ok: true, event: written };
      }
      return this.appendRecord({
        source: "claude",
        kind: STAGE_CHANGED,
        occurredAt: this.clock.now().toISOString(),
        id,
        label: changeRow,
      });
    });
  }

  private async appendRecord(input: unknown): Promise<RecordResult> {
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
    const text = JSON.stringify(event);
    await this.fs.appendFile(this.path, `${text}\n`);
    this.pin?.keep(text);
    return { ok: true, event };
  }

  async *stream(filter: ListFilter): AsyncIterable<LedgerLine> {
    const archive = await this.archiveFor(filter);
    const archived = archive === undefined ? none() : this.archived(archive);
    try {
      for await (const slot of history(archived, this.live())) {
        if (slot.from === "live") {
          const line = mayHold(slot.line, filter)
            ? lineOf(slot.line, filter)
            : undefined;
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
    if (this.pin !== undefined) {
      yield* await this.pin.lines();
      return;
    }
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

  async listOfKind(
    kind: Kind,
    filter: Omit<ListFilter, "kind"> = {},
  ): Promise<LedgerEvent[]> {
    if (ARCHIVED_KINDS.includes(kind)) {
      return (await this.list({ ...filter, kind })).events;
    }
    return stableRead(this.fs, this.clock, this.path, async () => {
      const events: LedgerEvent[] = [];
      try {
        for await (const line of this.fs.readLines(this.path)) {
          const event = parseKindLine(line, kind);
          if (event !== undefined && matches(event, filter)) {
            events.push(event);
          }
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      return events;
    });
  }
}

async function* none(): AsyncIterable<Placed<ArchiveEntry>> {}

function mayHold(text: string, filter: ListFilter): boolean {
  return filter.kind === undefined || mayHoldKind(text, filter.kind);
}

function mayHoldKind(text: string, kind: Kind): boolean {
  return text.includes(`"kind":${JSON.stringify(kind)}`);
}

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

function parseKindLine(line: string, kind: Kind): LedgerEvent | undefined {
  if (line === "") {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if ((value as { kind?: unknown } | null)?.kind !== kind) {
    return undefined;
  }
  const parsed = parseEvent(value, "stored");
  return parsed.ok ? (parsed.event as LedgerEvent) : undefined;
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
