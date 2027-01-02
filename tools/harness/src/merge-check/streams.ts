export interface StreamHandle {
  alive(): boolean;
  stop(): Promise<void>;
}

export interface StreamPorts {
  flagOn(): Promise<boolean>;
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

interface HeldStream {
  stream: StreamHandle;
  read: boolean;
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
    if (!(await this.ports.flagOn())) {
      return {
        skipped: true,
        reason: "flag-off",
        freed: await this.free(() => true),
      };
    }
    const open = new Set(await this.ports.openPullRequests());
    const freed = await this.free((pr) => !open.has(pr));
    const started: number[] = [];
    const restarted: number[] = [];
    const reread: number[] = [];
    const kept: number[] = [];
    for (const pr of open) {
      const before = this.held.get(pr);
      let entry: HeldStream;
      if (before?.stream.alive()) {
        if (before.read) {
          kept.push(pr);
          continue;
        }
        reread.push(pr);
        entry = before;
      } else {
        entry = { stream: await this.ports.open(pr), read: false };
        this.held.set(pr, entry);
        (before === undefined ? started : restarted).push(pr);
      }
      await this.ports.readState(pr);
      entry.read = true;
    }
    return { skipped: false, started, restarted, reread, kept, freed };
  }

  private async free(isFreed: (pr: number) => boolean): Promise<number[]> {
    const freed: number[] = [];
    for (const [pr, held] of this.held) {
      if (!isFreed(pr)) {
        continue;
      }
      await held.stream.stop();
      this.held.delete(pr);
      freed.push(pr);
    }
    return freed;
  }
}
