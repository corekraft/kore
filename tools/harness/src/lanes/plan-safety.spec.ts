import { beforeEach, describe, expect, it, vi } from "vitest";
import { planSync, type BdItem, type PlanIssue } from "./plan.js";
import { stubPlacement } from "./plan-support.js";

vi.mock("./placement.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./placement.js")>()),
  laneOf: vi.fn(),
  isOwnerGated: vi.fn(),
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
  body: "",
  subIssues: 0,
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

describe("planSync: what must not happen", () => {
  it("never reopens a closed bd item, even when GitHub has it open", () => {
    expect(
      planSync({
        issues: [issue(12)],
        prs: [],
        bd: [bd("kore-12", { status: "closed" })],
        trust: undefined,
      }),
    ).toEqual([]);
  });

  it("never deletes a bd item GitHub does not mention", () => {
    expect(
      planSync({ issues: [], prs: [], bd: [bd("kore-77")], trust: undefined }),
    ).toEqual([]);
  });

  it("never changes the priority or labels of an item bd already has", () => {
    const writes = planSync({
      issues: [issue(12, { labels: ["placed", "ready-for-human"] })],
      prs: [],
      bd: [bd("kore-12", { priority: 2, labels: [] })],
      trust: undefined,
    });
    expect(writes).toEqual([]);
  });

  it("writes no create for an item bd already has, even closed", () => {
    expect(
      planSync({
        issues: [issue(12)],
        prs: [],
        bd: [bd("kore-12", { status: "closed" })],
        trust: undefined,
      }),
    ).toEqual([]);
  });

  it("writes nothing for an empty input", () => {
    expect(planSync({ issues: [], prs: [], bd: [], trust: undefined })).toEqual(
      [],
    );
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
      trust: undefined,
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
