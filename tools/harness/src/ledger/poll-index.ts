import type { Clock, FileSystem } from "../runtime/index.js";
import { generationOf, stableRead } from "./archive-store.js";
import { parseStoredLine } from "./stored-line.js";
import type { LedgerEvent } from "./schema.js";

export interface PollIndex {
  readonly githubIds: ReadonlySet<string>;
  readonly latestGithub: { kind: string; occurredAt: string }[];
  readonly decided: { number: number }[];
}

const mayHold = (line: string): boolean =>
  line.includes('"github"') || line.includes('"decision.');

export class PollIndexer {
  private offset = 0;
  private generation: string | undefined;
  private githubIds = new Set<string>();
  private latest = new Map<string, string>();
  private decided = new Set<number>();

  constructor(
    private readonly fs: FileSystem,
    private readonly path: string,
  ) {}

  async refresh(): Promise<PollIndex> {
    const generation = await generationOf(this.fs, this.path);
    if (generation !== this.generation) {
      this.reset();
    }
    const text = await this.readNew();
    const end = text.lastIndexOf("\n") + 1;
    for (const line of text.slice(0, end).split("\n")) {
      const event = mayHold(line) ? parseStoredLine(line) : undefined;
      if (event !== undefined) {
        this.add(event);
      }
    }
    this.offset += Buffer.byteLength(text.slice(0, end));
    this.generation = generation;
    return {
      githubIds: this.githubIds,
      latestGithub: [...this.latest].map(([kind, occurredAt]) => ({
        kind,
        occurredAt,
      })),
      decided: [...this.decided].map((number) => ({ number })),
    };
  }

  private reset(): void {
    this.offset = 0;
    this.githubIds = new Set();
    this.latest = new Map();
    this.decided = new Set();
  }

  private async readNew(): Promise<string> {
    if (this.offset === 0) {
      return this.readFrom(0);
    }
    const text = await this.readFrom(this.offset - 1);
    if (text.startsWith("\n")) {
      return text.slice(1);
    }
    this.reset();
    return this.readFrom(0);
  }

  private async readFrom(offset: number): Promise<string> {
    try {
      return await this.fs.readFrom(this.path, offset);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return "";
      }
      throw error;
    }
  }

  private add(event: LedgerEvent): void {
    if (event.source === "github") {
      this.githubIds.add(event.id);
      const seen = this.latest.get(event.kind);
      if (
        seen === undefined ||
        Date.parse(event.occurredAt) > Date.parse(seen)
      ) {
        this.latest.set(event.kind, event.occurredAt);
      }
    }
    const decision =
      event.kind === "decision.made" ||
      (event.kind === "decision.defaulted" && event.wouldDefault !== true);
    if (decision && event.number !== undefined) {
      this.decided.add(event.number);
    }
  }
}

const held = new WeakMap<object, PollIndexer>();

export function pollIndexOf(
  ledger: { readonly path: string },
  fs: FileSystem,
  clock: Clock,
): Promise<PollIndex> {
  let indexer = held.get(ledger);
  if (indexer === undefined) {
    indexer = new PollIndexer(fs, ledger.path);
    held.set(ledger, indexer);
  }
  const kept = indexer;
  return stableRead(fs, clock, ledger.path, () => kept.refresh());
}
