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
  pageFixOf: (issue: number) =>
    `run \`harness decision page publish\` for #${issue}`,
  ownerPageGateOn: vi.fn(async () => false),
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

function runWith(page: PageState | undefined, pageGateOn: boolean) {
  return runTriage(ports(), "sender: triage", {
    charterOn: false,
    ...(page === undefined
      ? {}
      : { page: vi.fn(async () => page), pageGateOn }),
  });
}

beforeEach(() => {
  calls = [];
  vi.mocked(matchedBy).mockReturnValue(undefined);
  vi.mocked(blockersIn).mockReturnValue([]);
  vi.mocked(missingKinds).mockReturnValue([]);
  vi.mocked(planTriage).mockReturnValue(TO_OWNER);
});

describe("triage with the owner page gate on", () => {
  it("does not set ready-for-human when the page is missing; the issue keeps needs-triage and the reason is given", async () => {
    const [result] = await runWith({ state: "missing" }, true);
    expect(calls.some((call) => call.includes("+ready-for-human"))).toBe(false);
    expect(result).toMatchObject({ outcome: "left" });
    expect(result?.message).toContain("needs-triage");
    expect(result?.message).toContain("harness decision page publish");
  });

  it("does not set ready-for-human when the page is stale", async () => {
    const [result] = await runWith({ state: "stale" }, true);
    expect(calls.some((call) => call.includes("+ready-for-human"))).toBe(false);
    expect(result).toMatchObject({ outcome: "left" });
  });

  it("does not set ready-for-human when the state is unknown, naming the cause", async () => {
    const [result] = await runWith(
      { state: "unknown", cause: "gh failed" },
      true,
    );
    expect(calls.some((call) => call.includes("+ready-for-human"))).toBe(false);
    expect(result?.message).toContain("gh failed");
  });

  it("sets ready-for-human when the page is current", async () => {
    const [result] = await runWith({ state: "current" }, true);
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).toMatchObject({ outcome: "ready-for-human" });
  });
});

describe("triage with the owner page gate off", () => {
  it("sets ready-for-human even when the page is missing, and hands the state back to report", async () => {
    const [result] = await runWith({ state: "missing" }, false);
    expect(calls).toContain("relabel 5 +ready-for-human -needs-triage");
    expect(result).toMatchObject({
      outcome: "ready-for-human",
      page: { state: "missing" },
    });
  });
});

describe("triage without a page port", () => {
  it("sets ready-for-human as before, with no page read", async () => {
    const [result] = await runWith(undefined, false);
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

describe("the kept message of a triage run", () => {
  it("is posted once: a later run that finds it on the issue posts nothing", async () => {
    await runWith({ state: "missing" }, true);
    const posted = calls.find((call) => call.startsWith("comment 5 "));
    expect(posted).toBeDefined();
    const body = (posted ?? "").slice("comment 5 ".length);
    calls = [];
    await runTriage(
      { ...ports(), comments: () => Promise.resolve([body]) },
      "sender: triage",
      {
        charterOn: false,
        page: vi.fn(async (): Promise<PageState> => ({ state: "missing" })),
        pageGateOn: true,
      },
    );
    expect(calls.some((call) => call.startsWith("comment"))).toBe(false);
  });
});
