export const FACTORY_MERGE_FLAG = "factory-merge";

export interface StartedReview {
  head: string;
}

export interface StartReviewPorts {
  flagOn(): Promise<boolean>;
  lastStarted(pr: number): Promise<StartedReview | undefined>;
  stop(pr: number, review: StartedReview): Promise<void>;
  start(pr: number, head: string): Promise<void>;
}

export type StartReviewResult =
  | {
      started: false;
      reason: "flag-off" | "already-started";
      pr: number;
      head: string;
    }
  | { started: true; pr: number; head: string; stopped: string | undefined };

export class StartReview {
  constructor(private readonly ports: StartReviewPorts) {}

  async run(pr: number, head: string): Promise<StartReviewResult> {
    if (!(await this.ports.flagOn())) {
      return { started: false, reason: "flag-off", pr, head };
    }
    const last = await this.ports.lastStarted(pr);
    if (last?.head === head) {
      return { started: false, reason: "already-started", pr, head };
    }
    if (last !== undefined) {
      await this.ports.stop(pr, last);
    }
    await this.ports.start(pr, head);
    return { started: true, pr, head, stopped: last?.head };
  }
}
