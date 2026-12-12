import {
  JUDGE_REPOSITORY,
  QUEUE_REPOSITORIES,
  nextCandidate,
  type Candidate,
} from "./queue.js";

export interface QueuePorts {
  openHeads(repo: string): Promise<Candidate[]>;
  liveJudges(): Promise<number>;
  commentBodies(candidate: Candidate): Promise<string[]>;
  postHold(candidate: Candidate, text: string): Promise<void>;
}

export interface QueueReport {
  readonly liveJudges: number;
  readonly picked: Candidate | undefined;
  readonly holds: readonly Candidate[];
}

export const holdText = (head: string): string =>
  `Hold on head ${head}: the judge queue judges only ${JUDGE_REPOSITORY} for now, so this head is not judged.`;

export async function runQueue(ports: QueuePorts): Promise<QueueReport> {
  const heads = (
    await Promise.all(QUEUE_REPOSITORIES.map((repo) => ports.openHeads(repo)))
  ).flat();
  const holds: Candidate[] = [];
  for (const candidate of heads.filter((c) => c.repo !== JUDGE_REPOSITORY)) {
    const text = holdText(candidate.head);
    const bodies = await ports.commentBodies(candidate);
    if (!bodies.some((body) => body.includes(text))) {
      await ports.postHold(candidate, text);
      holds.push(candidate);
    }
  }
  const liveJudges = await ports.liveJudges();
  const picked =
    liveJudges === 0 ? nextCandidate(heads, new Set<string>()) : undefined;
  return { liveJudges, picked, holds };
}
