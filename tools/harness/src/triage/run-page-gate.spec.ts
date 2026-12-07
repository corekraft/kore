import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchedBy } from "../decision/index.js";
import type { PageState } from "../decision/index.js";
import {
  blockersIn,
  missingKinds,
  planTriage,
  type TriagePlan,
} from "./plan.js";
import { runTriage, type TriagePorts } from "./run.js";

vi.mock("../decision/index.js", () => ({
  isRejectNotice: vi.fn(() => false),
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
const TO_OWNER: TriagePlan = {
  outcome: "ready-for-human",
  add: ["ready-for-human"],
  remove: ["needs-triage"],
  message: "sent to the owner",
};

let calls: string[];

function ports(): TriagePorts {
  const note = (call: string) => {
    calls.push(call);
    return Promise.resolve();
  };
  return {
    issues: () => Promise.resolve([ISSUE]),
    comments: () => Promise.resolve([]),
    blockers: () => Promise.resolve([]),
    repositoryLabels: () => Promise.resolve([]),
    proposal: () => Promise.resolve({ summary: "report" }),
    link: (issue: number, blocker: number) => note(`link ${issue} ${blocker}`),
    comment: (issue: number, body: string) => note(`comment ${issue} ${body}`),
    relabel: (
      issue: number,
      add: readonly string[],
      remove: readonly string[],
    ) => note(`relabel ${issue} +${add.join()} -${remove.join()}`),
  } as TriagePorts;
}

function runWith(page: PageState | undefined) {
  return runTriage(ports(), "sender: triage", {
    charterOn: false,
    ...(page === undefined ? {} : { page: vi.fn(async () => page) }),
  });
}

beforeEach(() => {
  calls = [];
  vi.mocked(matchedBy).mockReturnValue(undefined);
  vi.mocked(blockersIn).mockReturnValue([]);
  vi.mocked(missingKinds).mockReturnValue([]);
  vi.mocked(planTriage).mockReturnValue(TO_OWNER);
});

describe("triage reports the owner page and never holds the label back", () => {
  it("sends the issue to the owner when the page is missing, and reports the state", async () => {
    const [result] = await runWith({ state: "missing" });
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).toMatchObject({
      outcome: "ready-for-human",
      page: { state: "missing" },
    });
  });

  it("sends the issue to the owner when the page is stale", async () => {
    const [result] = await runWith({ state: "stale" });
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).toMatchObject({ outcome: "ready-for-human" });
  });

  it("sends the issue to the owner when the state is unknown, and reports the unknown state", async () => {
    const [result] = await runWith({ state: "unknown", cause: "gh failed" });
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).toMatchObject({
      outcome: "ready-for-human",
      page: { state: "unknown", cause: "gh failed" },
    });
  });

  it("sends the issue to the owner and posts no kept comment, so a scheduled run cannot repost one", async () => {
    await runWith({ state: "missing" });
    const posted = calls.filter((call) => call.startsWith("comment 5 "));
    expect(posted.some((call) => call.includes("not current"))).toBe(false);
  });

  it("moves the whole plan when the page is missing, so ready-for-agent is still removed", async () => {
    vi.mocked(planTriage).mockReturnValue({
      ...TO_OWNER,
      remove: ["needs-triage", "ready-for-agent"],
    });
    await runWith({ state: "missing" });
    expect(calls).toContain(
      "relabel 5 +ready-for-human -needs-triage,ready-for-agent",
    );
  });

  it("sends the issue to the owner when the page is current", async () => {
    const [result] = await runWith({ state: "current" });
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).toMatchObject({ outcome: "ready-for-human" });
  });
});

describe("triage without a page port", () => {
  it("sets ready-for-human as before, with no page read", async () => {
    const [result] = await runWith(undefined);
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).not.toHaveProperty("page");
  });

  it("reads no page for a plan that does not send the issue to the owner", async () => {
    vi.mocked(planTriage).mockReturnValue({
      outcome: "ready-for-agent",
      add: ["ready-for-agent"],
      remove: ["needs-triage"],
      message: "moved",
    });
    const page = vi.fn(async (): Promise<PageState> => ({ state: "missing" }));
    await runTriage(ports(), "sender: triage", { charterOn: false, page });
    expect(page).not.toHaveBeenCalled();
  });
});
