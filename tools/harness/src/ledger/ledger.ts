import type { Clock, FileSystem, IdSource } from "../runtime/index.js";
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
    await this.fs.appendFile(this.path, `${JSON.stringify(event)}\n`);
    return { ok: true, event };
  }

  async *stream(filter: ListFilter): AsyncIterable<LedgerLine> {
    try {
      for await (const line of this.fs.readLines(this.path)) {
        if (line === "") {
          continue;
        }
        const event = parseLine(line);
        if (event === undefined) {
          yield { skipped: true };
        } else if (matches(event, filter)) {
          yield { event };
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  async list(filter: ListFilter): Promise<ListResult> {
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
  }

  async listOfKind(
    kind: Kind,
    filter: Omit<ListFilter, "kind"> = {},
  ): Promise<LedgerEvent[]> {
    const events: LedgerEvent[] = [];
    try {
      for await (const line of this.fs.readLines(this.path)) {
        const event = line === "" ? undefined : parseLine(line, kind);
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
  }
}

function parseLine(line: string, kind?: Kind): LedgerEvent | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (
    kind !== undefined &&
    (value as { kind?: unknown } | null)?.kind !== kind
  ) {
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
