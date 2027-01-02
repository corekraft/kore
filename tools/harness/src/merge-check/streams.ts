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
  | { skipped: true; reason: "flag-off" }
  | {
      skipped: false;
      started: number[];
      restarted: number[];
      kept: number[];
      freed: number[];
    };

export class KeepStreams {
  private readonly streams = new Map<number, StreamHandle>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly ports: StreamPorts) {}

  run(): Promise<KeepStreamsResult> {
    const next = this.queue.then(() => this.keep());
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async keep(): Promise<KeepStreamsResult> {
    if (!(await this.ports.flagOn())) {
      return { skipped: true, reason: "flag-off" };
    }
    const open = new Set(await this.ports.openPullRequests());
    const freed = await this.freeClosed(open);
    const started: number[] = [];
    const restarted: number[] = [];
    const kept: number[] = [];
    for (const pr of open) {
      const stream = this.streams.get(pr);
      if (stream?.alive()) {
        kept.push(pr);
        continue;
      }
      this.streams.set(pr, await this.ports.open(pr));
      await this.ports.readState(pr);
      (stream === undefined ? started : restarted).push(pr);
    }
    return { skipped: false, started, restarted, kept, freed };
  }

  private async freeClosed(open: ReadonlySet<number>): Promise<number[]> {
    const freed: number[] = [];
    for (const [pr, stream] of this.streams) {
      if (open.has(pr)) {
        continue;
      }
      this.streams.delete(pr);
      await stream.stop();
      freed.push(pr);
    }
    return freed;
  }
}
