import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchedBy } from "../decision/index.js";
import { TriageError } from "./error.js";
import { blockersIn, planTriage, type TriagePlan } from "./plan.js";
import { runTriage, type TriagePorts } from "./run.js";

vi.mock("../decision/index.js", () => ({
  isRejectNotice: vi.fn((body: string) => body === "rejected"),
  matchedBy: vi.fn(),
}));
vi.mock("./plan.js", () => ({ blockersIn: vi.fn(), planTriage: vi.fn() }));

const ISSUE = { number: 5, title: "T", body: "B", labels: ["needs-triage"] };
const READY: TriagePlan = {
  outcome: "ready-for-agent",
  add: ["ready-for-agent"],
  remove: ["needs-triage"],
  message: "moved",
};
const LEFT: TriagePlan = {
  outcome: "left",
  add: [],
  remove: [],
  message: "why not",
};
const POSTED = "sender: x\n\n<!-- kore-triage -->\nmoved";

let calls: string[];

function ports(over: Partial<TriagePorts> = {}): TriagePorts {
  const note = (call: string) => {
    calls.push(call);
    return Promise.resolve();
  };
  return {
    issues: () => Promise.resolve([ISSUE]),
    comments: () => Promise.resolve([]),
    blockers: () => Promise.resolve([]),
    link: (issue, blocker) => note(`link ${issue} ${blocker}`),
    comment: (issue, body) => note(`comment ${issue} ${body}`),
    relabel: (issue, add, remove) =>
      note(`relabel ${issue} +${add.join()} -${remove.join()}`),
    ...over,
  };
}

beforeEach(() => {
  calls = [];
  vi.mocked(matchedBy).mockReturnValue(undefined);
  vi.mocked(blockersIn).mockReturnValue([]);
  vi.mocked(planTriage).mockReturnValue(READY);
});

describe("one triage run", () => {
  it("matches the reserved categories on the title and the whole body", async () => {
    vi.mocked(matchedBy).mockReturnValue("destruction");

    await runTriage(ports(), "sender: x");

    expect(matchedBy).toHaveBeenCalledWith("T\nB");
    expect(planTriage).toHaveBeenCalledWith(ISSUE, "destruction", false);
  });

  it("tells the plan when a comment is a reject notice", async () => {
    await runTriage(
      ports({ comments: () => Promise.resolve(["hi", "rejected"]) }),
      "sender: x",
    );

    expect(planTriage).toHaveBeenCalledWith(ISSUE, undefined, true);
  });

  it("comments with the sender line first, then moves the labels", async () => {
    const results = await runTriage(ports(), "sender: x");

    expect(calls).toEqual([
      `comment 5 ${POSTED}`,
      "relabel 5 +ready-for-agent -needs-triage",
    ]);
    expect(results).toEqual([
      { number: 5, outcome: "ready-for-agent", message: "moved" },
    ]);
  });

  it("does not post again when an earlier run commented but did not relabel", async () => {
    await runTriage(
      ports({
        comments: () =>
          Promise.resolve([POSTED.replace("sender: x", "sender: y")]),
      }),
      "sender: x",
    );

    expect(calls).toEqual(["relabel 5 +ready-for-agent -needs-triage"]);
  });

  it("only comments on an issue it leaves, and not twice for one reason", async () => {
    vi.mocked(planTriage).mockReturnValue(LEFT);

    await runTriage(ports(), "sender: x");
    expect(calls).toEqual([
      "comment 5 sender: x\n\n<!-- kore-triage -->\nwhy not",
    ]);

    calls = [];
    await runTriage(
      ports({
        comments: () =>
          Promise.resolve(["sender: x\n\n<!-- kore-triage -->\nwhy not"]),
      }),
      "sender: x",
    );
    expect(calls).toEqual([]);
  });
});

describe("one triage run: edges and failures", () => {
  it("links the missing stated blockers before it releases the issue", async () => {
    vi.mocked(blockersIn).mockReturnValue([5, 7, 9]);

    await runTriage(
      ports({ blockers: () => Promise.resolve([7]) }),
      "sender: x",
    );

    expect(calls).toEqual([
      "link 5 9",
      "comment 5 sender: x\n\n<!-- kore-triage -->\nmoved Blocked-by edges: #7, #9.",
      "relabel 5 +ready-for-agent -needs-triage",
    ]);
  });

  it("keeps the labels of an issue it fails on, says why, and goes on", async () => {
    vi.mocked(blockersIn).mockImplementation(() => [9]);
    const other = { ...ISSUE, number: 6 };

    const results = await runTriage(
      ports({
        issues: () => Promise.resolve([ISSUE, other]),
        link: (issue) =>
          issue === 5
            ? Promise.reject(new TriageError("no issue 9"))
            : Promise.resolve(),
      }),
      "sender: x",
    );

    expect(calls[0]).toContain("comment 5");
    expect(calls[0]).toContain("no issue 9");
    expect(calls).not.toContain("relabel 5 +ready-for-agent -needs-triage");
    expect(calls).toContain("relabel 6 +ready-for-agent -needs-triage");
    expect(results.map((result) => result.outcome)).toEqual([
      "failed",
      "ready-for-agent",
    ]);
  });

  it("reports a failure whose comment also fails", async () => {
    const fail = () => Promise.reject(new TriageError("gh is down"));

    const results = await runTriage(
      ports({ comments: fail, comment: fail }),
      "sender: x",
    );

    expect(results).toEqual([
      { number: 5, outcome: "failed", message: "gh is down" },
    ]);
    expect(calls).toEqual([]);
  });

  it("rethrows an error it does not expect", async () => {
    await expect(
      runTriage(
        ports({ comments: () => Promise.reject(new Error("bug")) }),
        "sender: x",
      ),
    ).rejects.toThrow("bug");
  });
});
