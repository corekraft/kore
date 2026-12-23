import { QUEUE_REPOSITORIES, nextCandidate, type Candidate } from "./queue.js";

export interface QueuePorts {
  openHeads(repo: string): Promise<Candidate[]>;
  liveJudges(): Promise<number>;
  commentBodies(candidate: Candidate): Promise<string[]>;
  postHold(candidate: Candidate, text: string): Promise<void>;
}

export interface QueueReport {
  readonly liveJudges: number;
  readonly picked: Candidate | undefined;
}

export async function runQueue(ports: QueuePorts): Promise<QueueReport> {
  const heads = (
    await Promise.all(QUEUE_REPOSITORIES.map((repo) => ports.openHeads(repo)))
  ).flat();
  const liveJudges = await ports.liveJudges();
  const picked =
    liveJudges === 0 ? nextCandidate(heads, new Set<string>()) : undefined;
  return { liveJudges, picked };
}
