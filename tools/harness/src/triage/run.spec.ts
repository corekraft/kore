import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchedBy } from "../decision/index.js";
import { TriageError } from "./error.js";
import {
  blockersIn,
  missingKinds,
  planTriage,
  type TriagePlan,
} from "./plan.js";
import { parseProposal } from "./proposal.js";
import { runTriage, type TriagePorts } from "./run.js";

vi.mock("../decision/index.js", () => ({
  isRejectNotice: vi.fn((body: string) => body === "rejected"),
  matchedBy: vi.fn(),
}));
vi.mock("./plan.js", () => ({
  NEEDS_TRIAGE: "needs-triage",
  blockersIn: vi.fn(),
  missingKinds: vi.fn(),
  planTriage: vi.fn(),
}));
vi.mock("./proposal.js", () => ({ parseProposal: vi.fn() }));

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
    repositoryLabels: () => Promise.resolve(["shape:impl"]),
    proposal: (issue) => {
      calls.push(`session ${issue.number}`);
      return Promise.resolve({ summary: "report" });
    },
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
  vi.mocked(missingKinds).mockReturnValue([]);
  vi.mocked(parseProposal).mockReset();
  vi.mocked(planTriage).mockReturnValue(READY);
});

describe("one triage run", () => {
  it("matches the reserved categories on the title and the whole body", async () => {
    vi.mocked(matchedBy).mockReturnValue("destruction");

    await runTriage(ports(), "sender: x");

    expect(matchedBy).toHaveBeenCalledWith("T\nB", false);
    expect(planTriage).toHaveBeenCalledWith(
      ISSUE,
      "destruction",
      false,
      [],
      false,
    );
  });

  it("tells the plan when a comment is a reject notice", async () => {
    await runTriage(
      ports({ comments: () => Promise.resolve(["hi", "rejected"]) }),
      "sender: x",
    );

    expect(planTriage).toHaveBeenCalledWith(ISSUE, undefined, true, [], false);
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

describe("one triage run: an issue that lacks a label", () => {
  const PROPOSAL = {
    shape: "shape:impl",
    product: "product-factory",
    reason: "harness code",
  };

  beforeEach(() => {
    vi.mocked(missingKinds).mockReturnValue(["shape", "product"]);
    vi.mocked(parseProposal).mockReturnValue(PROPOSAL);
  });

  it("starts no session for an issue that lacks nothing it may ask about", async () => {
    vi.mocked(missingKinds).mockReturnValue([]);
    vi.mocked(matchedBy).mockReturnValue("destruction");

    await runTriage(ports(), "sender: x");

    expect(missingKinds).toHaveBeenCalledWith(ISSUE, "destruction", false);
    expect(calls).not.toContain("session 5");
  });

  it("applies the missing labels and gives the session's reason", async () => {
    const results = await runTriage(ports(), "sender: x");

    expect(parseProposal).toHaveBeenCalledWith("report", ["shape:impl"]);
    expect(planTriage).toHaveBeenCalledWith(ISSUE, undefined, false, [
      "shape:impl",
      "product-factory",
    ]);
    expect(results[0]?.message).toBe(
      "A triage session proposed shape:impl and product-factory: `harness code`. moved",
    );
    expect(calls.at(-1)).toBe("relabel 5 +ready-for-agent -needs-triage");
  });

  it("adds only the kind the issue lacks", async () => {
    vi.mocked(missingKinds).mockReturnValue(["product"]);

    await runTriage(ports(), "sender: x");

    expect(planTriage).toHaveBeenCalledWith(ISSUE, undefined, false, [
      "product-factory",
    ]);
  });

  it("keeps the labels and says why when the proposal is refused", async () => {
    vi.mocked(parseProposal).mockReturnValue({ refusal: "two shapes" });

    const results = await runTriage(ports(), "sender: x");

    expect(results[0]?.outcome).toBe("left");
    expect(results[0]?.message).toContain("two shapes");
    expect(planTriage).not.toHaveBeenCalled();
    expect(calls).toEqual(["session 5", expect.stringContaining("comment 5")]);
  });

  it("refuses when the session ended with no usable report", async () => {
    const results = await runTriage(
      ports({
        proposal: () => Promise.resolve({ failure: "it stopped" }),
      }),
      "sender: x",
    );

    expect(results[0]?.outcome).toBe("left");
    expect(results[0]?.message).toContain("it stopped");
    expect(parseProposal).not.toHaveBeenCalled();
  });

  it("links stated blockers but says and moves nothing while the session works", async () => {
    vi.mocked(blockersIn).mockReturnValue([9]);

    const results = await runTriage(
      ports({ proposal: () => Promise.resolve("pending") }),
      "sender: x",
    );

    expect(results[0]?.outcome).toBe("pending");
    expect(calls).toEqual(["link 5 9"]);
  });
});

describe("one triage run routed by the charter matcher", () => {
  beforeEach(() => {
    vi.mocked(matchedBy).mockImplementation((_text, charterOn) =>
      charterOn === true ? "credentials" : "architecture",
    );
  });

  it("routes by the hard limits and secret paths when the charter matcher is on", async () => {
    await runTriage(ports(), "sender: x", { charterOn: true });

    expect(matchedBy).toHaveBeenCalledWith("T\nB", true);
    expect(planTriage).toHaveBeenCalledWith(
      ISSUE,
      "credentials",
      false,
      [],
      true,
    );
  });

  it("routes by the reserved list when the charter matcher is off", async () => {
    await runTriage(ports(), "sender: x", { charterOn: false });

    expect(matchedBy).toHaveBeenCalledWith("T\nB", false);
    expect(planTriage).toHaveBeenCalledWith(
      ISSUE,
      "architecture",
      false,
      [],
      false,
    );
  });

  it("routes by the reserved list when no options are given, as main does", async () => {
    await runTriage(ports(), "sender: x");

    expect(matchedBy).toHaveBeenCalledWith("T\nB", false);
  });

  it("does not send an issue to the owner for a reserved match the charter matcher does not name", async () => {
    vi.mocked(matchedBy).mockImplementation((_text, charterOn) =>
      charterOn === true ? undefined : "architecture",
    );

    await runTriage(ports(), "sender: x", { charterOn: true });

    expect(planTriage).toHaveBeenCalledWith(ISSUE, undefined, false, [], true);
  });
});
