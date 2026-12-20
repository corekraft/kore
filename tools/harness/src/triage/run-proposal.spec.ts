import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchedBy } from "../decision/index.js";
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
const PROPOSAL = {
  shape: "shape:impl",
  product: "product-factory",
  reason: "harness code",
};
const READY: TriagePlan = {
  outcome: "ready-for-agent",
  add: ["ready-for-agent"],
  remove: ["needs-triage"],
  message: "moved",
};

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

function plannedWith(proposed: string[]): void {
  expect(planTriage).toHaveBeenCalledWith(
    ISSUE,
    undefined,
    false,
    proposed,
    false,
    undefined,
  );
}

beforeEach(() => {
  calls = [];
  vi.mocked(matchedBy).mockReturnValue(undefined);
  vi.mocked(blockersIn).mockReturnValue([]);
  vi.mocked(missingKinds).mockReturnValue(["shape", "product"]);
  vi.mocked(parseProposal).mockReturnValue(PROPOSAL);
  vi.mocked(planTriage).mockReturnValue(READY);
});

describe("one triage run: an issue that lacks a label", () => {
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
    plannedWith(["shape:impl", "product-factory"]);
    expect(results[0]?.message).toBe(
      "A triage session proposed shape:impl and product-factory: `harness code`. moved",
    );
    expect(calls.at(-1)).toBe("relabel 5 +ready-for-agent -needs-triage");
  });

  it("adds only the kind the issue lacks", async () => {
    vi.mocked(missingKinds).mockReturnValue(["product"]);

    await runTriage(ports(), "sender: x");

    plannedWith(["product-factory"]);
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
