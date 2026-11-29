import { beforeEach, describe, expect, it, vi } from "vitest";
import { planSync, type BdItem, type PlanIssue, type PlanPr } from "./plan.js";
import { stubPlacement } from "./plan-support.js";
import { expediteSet } from "./placement.js";

vi.mock("./placement.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./placement.js")>()),
  laneOf: vi.fn(),
  isOwnerGated: vi.fn(),
  expediteSet: vi.fn(),
  priorityOf: vi.fn(),
  issueDescription: vi.fn(),
  prDescription: vi.fn(),
  prRefs: vi.fn(),
}));

const issue = (number: number, extra: Partial<PlanIssue> = {}): PlanIssue => ({
  number,
  title: `Ticket ${number}`,
  state: "OPEN",
  labels: ["placed"],
  blockedBy: [],
  ...extra,
});

const pr = (number: number, extra: Partial<PlanPr> = {}): PlanPr => ({
  number,
  title: `PR ${number}`,
  state: "OPEN",
  body: "",
  labels: [],
  mergeState: "CLEAN",
  ...extra,
});

const bd = (id: string, extra: Partial<BdItem> = {}): BdItem => ({
  id,
  status: "open",
  priority: 2,
  labels: [],
  dependsOn: [],
  ...extra,
});

beforeEach(stubPlacement);

describe("planSync: adds", () => {
  it("creates an open placed ticket that bd lacks, with its lane, priority, labels and description", () => {
    expect(planSync({ issues: [issue(12)], prs: [], bd: [] })).toEqual([
      {
        op: "create",
        id: "kore-12",
        title: "#12 Ticket 12",
        priority: 2,
        labels: ["lane-x", "gh-12"],
        externalRef: "gh-12",
        description: "desc 12 false",
      },
    ]);
  });

  it("gives an owner-gated ticket P1 and the owner-action label", () => {
    const writes = planSync({
      issues: [issue(13, { labels: ["placed", "ready-for-human"] })],
      prs: [],
      bd: [],
    });
    expect(writes).toEqual([
      expect.objectContaining({
        op: "create",
        id: "kore-13",
        priority: 1,
        labels: ["lane-x", "gh-13", "owner-action"],
        description: "desc 13 true",
      }),
    ]);
  });

  it("gives an expedite ticket P1", () => {
    vi.mocked(expediteSet).mockReturnValue(new Set([12]));
    expect(planSync({ issues: [issue(12)], prs: [], bd: [] })).toEqual([
      expect.objectContaining({ id: "kore-12", priority: 1 }),
    ]);
  });

  it("gives a live-proof ticket the live-proof label", () => {
    const writes = planSync({
      issues: [issue(14, { labels: ["placed", "live-proof"] })],
      prs: [],
      bd: [],
    });
    expect(writes).toEqual([
      expect.objectContaining({ labels: ["lane-x", "gh-14", "live-proof"] }),
    ]);
  });

  it("does not place an unlabelled ticket", () => {
    expect(
      planSync({ issues: [issue(15, { labels: [] })], prs: [], bd: [] }),
    ).toEqual([]);
  });
});

describe("planSync: adds PRs and factory edges", () => {
  it("creates a PR item at P0 that blocks its ticket", () => {
    const writes = planSync({
      issues: [issue(12)],
      prs: [pr(30, { body: "Refs #12" })],
      bd: [],
    });
    expect(writes).toEqual([
      expect.objectContaining({ op: "create", id: "kore-12" }),
      {
        op: "create",
        id: "kore-pr30",
        title: "PR #30 PR 30",
        priority: 0,
        labels: ["lane-x", "pr-30", "pull-request"],
        externalRef: "gh-pr-30",
        description: "pr 30 CLEAN",
      },
      { op: "blocks", blocked: "kore-12", blocker: "kore-pr30" },
    ]);
  });

  it("skips a PR labelled autorelease: pending", () => {
    const writes = planSync({
      issues: [issue(12)],
      prs: [pr(31, { body: "Refs #12", labels: ["autorelease: pending"] })],
      bd: [],
    });
    expect(writes.map((w) => (w.op === "create" ? w.id : w.op))).toEqual([
      "kore-12",
    ]);
  });

  it("does not place a PR whose ticket has no lane", () => {
    expect(
      planSync({
        issues: [issue(12, { labels: [] })],
        prs: [pr(30, { body: "Refs #12" })],
        bd: [],
      }),
    ).toEqual([]);
  });

  it("places a factory PR in the factory lane without a ticket", () => {
    expect(planSync({ issues: [], prs: [pr(1983)], bd: [] })).toEqual([
      expect.objectContaining({
        id: "kore-pr1983",
        labels: ["lane-factory", "pr-1983", "pull-request"],
        priority: 0,
      }),
    ]);
  });

  it("adds the factory edges once both ends exist", () => {
    const writes = planSync({
      issues: [issue(2020), issue(2019)],
      prs: [],
      bd: [],
    });
    expect(writes.filter((w) => w.op === "blocks")).toEqual([
      { op: "blocks", blocked: "kore-2020", blocker: "kore-2019" },
    ]);
  });
});

describe("planSync: edges", () => {
  it("adds a blocks edge from an open blocker when both ends are present", () => {
    const writes = planSync({
      issues: [
        issue(12, { blockedBy: [{ number: 11, state: "OPEN" }] }),
        issue(11),
      ],
      prs: [],
      bd: [],
    });
    expect(writes).toContainEqual({
      op: "blocks",
      blocked: "kore-12",
      blocker: "kore-11",
    });
  });

  it("does not add a blocks edge that bd already has", () => {
    const writes = planSync({
      issues: [
        issue(12, { blockedBy: [{ number: 11, state: "OPEN" }] }),
        issue(11),
      ],
      prs: [],
      bd: [bd("kore-12", { dependsOn: ["kore-11"] }), bd("kore-11")],
    });
    expect(writes).toEqual([]);
  });

  it("does not add a blocks edge to a blocker that is not placed", () => {
    const writes = planSync({
      issues: [
        issue(12, { blockedBy: [{ number: 11, state: "OPEN" }] }),
        issue(11, { labels: [] }),
      ],
      prs: [],
      bd: [bd("kore-12")],
    });
    expect(writes).toEqual([]);
  });

  it("does not add a blocks edge for a closed blocker", () => {
    const writes = planSync({
      issues: [
        issue(12, { blockedBy: [{ number: 11, state: "CLOSED" }] }),
        issue(11),
      ],
      prs: [],
      bd: [bd("kore-12"), bd("kore-11")],
    });
    expect(writes).toEqual([]);
  });
});

describe("planSync: closes", () => {
  it("closes an open bd item whose GitHub issue is closed, with the reason", () => {
    expect(
      planSync({
        issues: [issue(12, { state: "CLOSED" })],
        prs: [],
        bd: [bd("kore-12")],
      }),
    ).toEqual([
      { op: "close", id: "kore-12", reason: "GitHub issue #12 is closed" },
    ]);
  });

  it("closes a bd PR item whose PR has merged", () => {
    expect(
      planSync({
        issues: [],
        prs: [pr(30, { state: "MERGED" })],
        bd: [bd("kore-pr30")],
      }),
    ).toEqual([
      { op: "close", id: "kore-pr30", reason: "GitHub pr #30 is merged" },
    ]);
  });

  it("does not close an item bd already has closed", () => {
    expect(
      planSync({
        issues: [issue(12, { state: "CLOSED" })],
        prs: [],
        bd: [bd("kore-12", { status: "closed" })],
      }),
    ).toEqual([]);
  });

  it("does not close an item GitHub still has open", () => {
    expect(
      planSync({ issues: [issue(12)], prs: [], bd: [bd("kore-12")] }),
    ).toEqual([]);
  });
});

describe("planSync: what must not happen", () => {
  it("never reopens a closed bd item, even when GitHub has it open", () => {
    expect(
      planSync({
        issues: [issue(12)],
        prs: [],
        bd: [bd("kore-12", { status: "closed" })],
      }),
    ).toEqual([]);
  });

  it("never deletes a bd item GitHub does not mention", () => {
    expect(planSync({ issues: [], prs: [], bd: [bd("kore-77")] })).toEqual([]);
  });

  it("never changes the priority or labels of an item bd already has", () => {
    const writes = planSync({
      issues: [issue(12, { labels: ["placed", "ready-for-human"] })],
      prs: [],
      bd: [bd("kore-12", { priority: 2, labels: [] })],
    });
    expect(writes).toEqual([]);
  });

  it("writes no create for an item bd already has, even closed", () => {
    expect(
      planSync({
        issues: [issue(12)],
        prs: [],
        bd: [bd("kore-12", { status: "closed" })],
      }),
    ).toEqual([]);
  });

  it("writes nothing for an empty input", () => {
    expect(planSync({ issues: [], prs: [], bd: [] })).toEqual([]);
  });
});

describe("planSync: order", () => {
  it("writes creates, then blocks edges, then closes, each sorted by id", () => {
    const writes = planSync({
      issues: [
        issue(12, { blockedBy: [{ number: 11, state: "OPEN" }] }),
        issue(11),
        issue(9, { state: "CLOSED" }),
      ],
      prs: [],
      bd: [bd("kore-9")],
    });
    expect(writes.map((w) => w.op)).toEqual([
      "create",
      "create",
      "blocks",
      "close",
    ]);
    expect(writes.map((w) => (w.op === "create" ? w.id : ""))).toEqual([
      "kore-11",
      "kore-12",
      "",
      "",
    ]);
  });
});
