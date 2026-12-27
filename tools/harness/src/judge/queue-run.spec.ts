import { describe, expect, it, vi } from "vitest";
import { nextCandidate, type Candidate } from "./queue.js";
import { runQueue } from "./queue-run.js";

vi.mock("./queue.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue.js")>()),
  nextCandidate: vi.fn(),
}));

const KORE = "corekraft/kore";
const UNDERCURRENT = "corekraft/undercurrent";
const HEAD = "a".repeat(40);
const kore = (number: number): Candidate => ({
  repo: KORE,
  number,
  head: HEAD,
});
const undercurrent = (number: number): Candidate => ({
  repo: UNDERCURRENT,
  number,
  head: HEAD,
});

function portsWith(heads: Candidate[], { live = 0 } = {}) {
  return {
    openHeads: vi.fn((repo: string) =>
      Promise.resolve(heads.filter((c) => c.repo === repo)),
    ),
    liveJudges: vi.fn(() => Promise.resolve(live)),
    commentBodies: vi.fn((_candidate: Candidate) => Promise.resolve([])),
    postHold: vi.fn((_candidate: Candidate, _text: string) =>
      Promise.resolve(),
    ),
  };
}

describe("the queue reads corekraft/kore only", () => {
  it("lists no pull request of corekraft/undercurrent, and comments on none", async () => {
    const ports = portsWith([kore(7), undercurrent(3)]);

    await runQueue(ports);

    expect(ports.openHeads).toHaveBeenCalledTimes(1);
    expect(ports.openHeads).toHaveBeenCalledWith(KORE);
    expect(ports.openHeads).not.toHaveBeenCalledWith(UNDERCURRENT);
    expect(ports.commentBodies).not.toHaveBeenCalled();
    expect(ports.postHold).not.toHaveBeenCalled();
  });
});

describe("the queue picks at most one head, and only while no judge is live", () => {
  it("picks the head that nextCandidate chooses from the heads of corekraft/kore, with no head judged yet", async () => {
    vi.mocked(nextCandidate).mockReturnValue(kore(7));
    const ports = portsWith([undercurrent(3), kore(7)]);

    const report = await runQueue(ports);

    expect(nextCandidate).toHaveBeenCalledWith([kore(7)], new Set<string>());
    expect(report.picked).toEqual(kore(7));
  });

  it("picks nothing while a judge is live, and never asks for a pick", async () => {
    vi.mocked(nextCandidate).mockClear();
    const report = await runQueue(portsWith([kore(7)], { live: 1 }));

    expect(report.picked).toBeUndefined();
    expect(report.liveJudges).toBe(1);
    expect(nextCandidate).not.toHaveBeenCalled();
  });
});
