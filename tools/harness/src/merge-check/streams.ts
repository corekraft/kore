export interface StreamHandle {
  alive(): boolean;
  stop(): Promise<void>;
}

export const FACTORY_MERGE_FLAG = "factory-merge";

export interface StreamPorts {
  flagOn(flag: string): Promise<boolean>;
  openPullRequests(): Promise<readonly number[]>;
  open(pr: number): Promise<StreamHandle>;
  readState(pr: number): Promise<void>;
}

export type KeepStreamsResult =
  | { skipped: true; reason: "flag-off"; freed: number[] }
  | {
      skipped: false;
      started: number[];
      restarted: number[];
      reread: number[];
      kept: number[];
      freed: number[];
    };

type KeepOutcome = "kept" | "started" | "restarted" | "reread";

interface HeldStream {
  stream: StreamHandle;
  read: boolean;
}

interface StreamFailure {
  pr: number;
  error: unknown;
}

export class KeepStreams {
  private readonly held = new Map<number, HeldStream>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly ports: StreamPorts) {}

  run(): Promise<KeepStreamsResult> {
    const next = this.queue.then(() => this.keep());
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async keep(): Promise<KeepStreamsResult> {
    const failures: StreamFailure[] = [];
    if (!(await this.ports.flagOn(FACTORY_MERGE_FLAG))) {
      const freed = await this.free(() => true, failures);
      refuseFailures(failures);
      return { skipped: true, reason: "flag-off", freed };
    }
    const open = new Set(await this.ports.openPullRequests());
    const freed = await this.free((pr) => !open.has(pr), failures);
    const outcomes: Record<KeepOutcome, number[]> = {
      kept: [],
      started: [],
      restarted: [],
      reread: [],
    };
    for (const pr of open) {
      try {
        outcomes[await this.keepOne(pr)].push(pr);
      } catch (error) {
        failures.push({ pr, error });
      }
    }
    refuseFailures(failures);
    return {
      skipped: false,
      started: outcomes.started,
      restarted: outcomes.restarted,
      reread: outcomes.reread,
      kept: outcomes.kept,
      freed,
    };
  }

  private async keepOne(pr: number): Promise<KeepOutcome> {
    const before = this.held.get(pr);
    if (before?.stream.alive()) {
      if (before.read) {
        return "kept";
      }
      await this.ports.readState(pr);
      before.read = true;
      return "reread";
    }
    const entry: HeldStream = {
      stream: await this.ports.open(pr),
      read: false,
    };
    this.held.set(pr, entry);
    await this.ports.readState(pr);
    entry.read = true;
    return before === undefined ? "started" : "restarted";
  }

  private async free(
    isFreed: (pr: number) => boolean,
    failures: StreamFailure[],
  ): Promise<number[]> {
    const freed: number[] = [];
    for (const [pr, held] of this.held) {
      if (!isFreed(pr)) {
        continue;
      }
      try {
        await held.stream.stop();
      } catch (error) {
        failures.push({ pr, error });
        continue;
      }
      this.held.delete(pr);
      freed.push(pr);
    }
    return freed;
  }
}

function refuseFailures(failures: readonly StreamFailure[]): void {
  if (failures.length === 0) {
    return;
  }
  const prs = failures.map((failure) => failure.pr).join(", ");
  const causes = failures
    .map((failure) => `pull request ${failure.pr}: ${messageOf(failure.error)}`)
    .join("; ");
  throw new Error(
    `Could not update the streams of pull requests ${prs}. ${causes}. Run the merge check again: each stream that failed is held and tried again on that run.`,
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
