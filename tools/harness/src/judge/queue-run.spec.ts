import { describe, expect, it, vi } from "vitest";
import { nextCandidate, type Candidate } from "./queue.js";
import { holdText, runQueue } from "./queue-run.js";

vi.mock("./queue.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue.js")>()),
  nextCandidate: vi.fn(),
}));

const KORE = "corekraft/kore";
const UNDERCURRENT = "corekraft/undercurrent";
const HEAD = "a".repeat(40);
const NEXT_HEAD = "b".repeat(40);
const kore = (number: number): Candidate => ({
  repo: KORE,
  number,
  head: HEAD,
});
const undercurrent = (number: number, head = HEAD): Candidate => ({
  repo: UNDERCURRENT,
  number,
  head,
});

function portsWith(
  heads: Candidate[],
  { live = 0, comments = [] as string[] } = {},
) {
  return {
    openHeads: vi.fn((repo: string) =>
      Promise.resolve(heads.filter((c) => c.repo === repo)),
    ),
    liveJudges: vi.fn(() => Promise.resolve(live)),
    commentBodies: vi.fn(() => Promise.resolve(comments)),
    postHold: vi.fn((_candidate: Candidate, _text: string) =>
      Promise.resolve(),
    ),
  };
}

describe("the queue holds each undercurrent head once, and no corekraft/kore head", () => {
  it("posts one hold on each undercurrent head and none on a corekraft/kore head", async () => {
    const ports = portsWith([kore(7), undercurrent(3)]);

    const report = await runQueue(ports);

    expect(ports.postHold).toHaveBeenCalledTimes(1);
    expect(ports.postHold).toHaveBeenCalledWith(
      undercurrent(3),
      holdText(HEAD),
    );
    expect(report.holds).toEqual([undercurrent(3)]);
  });

  it("posts no second hold for a head that a hold already names", async () => {
    const ports = portsWith([undercurrent(3)], { comments: [holdText(HEAD)] });

    await runQueue(ports);

    expect(ports.postHold).not.toHaveBeenCalled();
  });

  it("posts a hold for a new head of a pull request whose earlier head was held", async () => {
    const ports = portsWith([undercurrent(3, NEXT_HEAD)], {
      comments: [holdText(HEAD)],
    });

    await runQueue(ports);

    expect(ports.postHold).toHaveBeenCalledWith(
      undercurrent(3, NEXT_HEAD),
      holdText(NEXT_HEAD),
    );
  });

  it("builds the hold from the head and the judged repository alone", () => {
    expect(holdText(HEAD)).toBe(
      `Hold on head ${HEAD}: the judge queue judges only corekraft/kore for now, so this head is not judged.`,
    );
  });
});

describe("the queue picks at most one head, and only while no judge is live", () => {
  it("picks the head that nextCandidate chooses from every listed head, with no head judged yet", async () => {
    vi.mocked(nextCandidate).mockReturnValue(kore(7));
    const ports = portsWith([undercurrent(3), kore(7)]);

    const report = await runQueue(ports);

    expect(nextCandidate).toHaveBeenCalledWith(
      [kore(7), undercurrent(3)],
      new Set<string>(),
    );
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
