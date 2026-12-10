import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";
import { verdictHeads } from "./verdict-carry.js";
import { carriedTrail } from "./verdict-trail-carry.js";
import { gateFor, type Trail, type TrailScope } from "./verdict-trail.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("./verdict-carry.js", () => ({ verdictHeads: vi.fn() }));

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const OLD = "0123456789abcdef0123456789abcdef01234567";
const OWNER = "junners";
const EARLY = "2026-01-02T03:00:00Z";
const SENT = "2026-01-02T04:00:00Z";

const FS = { name: "fs" };
const RUNNER = { name: "runner" };
const context = {
  deps: { fs: FS, runner: RUNNER },
} as unknown as CommandContext;
const scope: TrailScope = {
  root: "/root",
  repo: "corekraft/kore",
  pr: 42,
  owner: OWNER,
  rerun: "harness judge merge 42",
};
const record = { baseRefName: "main", headRefOid: HEAD };

const judgeOn = (commit: string) => ({
  kind: "judge" as const,
  login: "kore-judge",
  commit,
  at: EARLY,
});
const ownerOn = (commit: string) => ({
  kind: "owner" as const,
  login: OWNER,
  commit,
  at: EARLY,
});
const sentOn = (head: string) => ({
  head,
  reason: "not right",
  login: "kore-judge",
  at: SENT,
});

const trailWith = (
  approvals: Trail["approvals"],
  sendBacks: Trail["sendBacks"] = [],
): Trail => ({ approvals, sendBacks });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(localFlagOn).mockResolvedValue(false);
  vi.mocked(verdictHeads).mockResolvedValue([HEAD]);
});

describe("carriedTrail with the verdict-carry flag off", () => {
  it("keeps each verdict on the head it names, and records that the earlier head would carry", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLD]);

    const trail = await carriedTrail(
      context,
      scope,
      trailWith([judgeOn(OLD)], [sentOn(OLD)]),
      record,
    );

    expect(trail.approvals[0]?.commit).toBe(OLD);
    expect(trail.sendBacks[0]?.head).toBe(OLD);
    expect(trail.carries).toEqual([
      { from: OLD, to: HEAD, outcome: "would carry" },
    ]);
  });

  it("asks the carry about the earlier heads on the base branch, with the carry read on", async () => {
    await carriedTrail(context, scope, trailWith([judgeOn(OLD)]), record);

    expect(verdictHeads).toHaveBeenCalledWith(RUNNER, {
      root: "/root",
      repo: "corekraft/kore",
      base: "main",
      head: HEAD,
      earlierHeads: [OLD],
      carryOn: true,
    });
  });

  it("reads nothing more when every verdict is on the current head", async () => {
    const trail = trailWith([judgeOn(HEAD)]);

    expect(await carriedTrail(context, scope, trail, record)).toEqual(trail);
    expect(verdictHeads).not.toHaveBeenCalled();
    expect(localFlagOn).not.toHaveBeenCalled();
  });

  it("keeps the trail as it is when gh names no base branch or head", async () => {
    const trail = trailWith([judgeOn(OLD)]);

    expect(await carriedTrail(context, scope, trail, {})).toBe(trail);
    expect(verdictHeads).not.toHaveBeenCalled();
  });
});

describe("carriedTrail with the verdict-carry flag on", () => {
  beforeEach(() => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
  });

  it("reads the verdict-carry flag from the local overlay", async () => {
    await carriedTrail(context, scope, trailWith([judgeOn(OLD)]), record);

    expect(localFlagOn).toHaveBeenCalledWith(FS, "/root", "verdict-carry");
  });

  it("moves a judge approval of a carried head onto the current head, and keeps where it came from", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLD]);

    const trail = await carriedTrail(
      context,
      scope,
      trailWith([judgeOn(OLD)]),
      record,
    );

    expect(trail.approvals[0]).toMatchObject({
      kind: "judge",
      commit: HEAD,
      carriedFrom: OLD,
    });
    expect(trail.carries).toEqual([
      { from: OLD, to: HEAD, outcome: "carried" },
    ]);
  });

  it("does not move a bare owner review of an earlier head", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLD]);

    const trail = await carriedTrail(
      context,
      scope,
      trailWith([ownerOn(OLD)]),
      record,
    );

    expect(trail.approvals[0]).toMatchObject({ kind: "owner", commit: OLD });
    expect(trail.approvals[0]?.carriedFrom).toBeUndefined();
  });

  it("moves a send-back of a carried head onto the current head, so it still blocks", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLD]);

    const trail = await carriedTrail(
      context,
      scope,
      trailWith([judgeOn(OLD)], [sentOn(OLD)]),
      record,
    );

    expect(trail.sendBacks[0]).toMatchObject({
      head: HEAD,
      carriedFrom: OLD,
    });
  });

  it("keeps each verdict on its own head when git cannot prove the carry", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD]);

    const trail = await carriedTrail(
      context,
      scope,
      trailWith([judgeOn(OLD)]),
      record,
    );

    expect(trail.approvals[0]?.commit).toBe(OLD);
    expect(trail.carries).toEqual([]);
  });
});

describe("the merge gate reads a carried verdict on the current head", () => {
  const rerun = { merge: "harness judge merge 42" };

  beforeEach(() => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLD]);
  });

  it("lets the current head merge on a judge approval of a carried head", async () => {
    const trail = await carriedTrail(
      context,
      scope,
      trailWith([judgeOn(OLD)]),
      record,
    );

    expect(gateFor(trail, HEAD, 42, rerun).ok).toBe(true);
  });

  it("refuses the current head when a send-back of a carried head is newer than the carried approval", async () => {
    const trail = await carriedTrail(
      context,
      scope,
      trailWith([judgeOn(OLD)], [sentOn(OLD)]),
      record,
    );

    expect(gateFor(trail, HEAD, 42, rerun).ok).toBe(false);
  });

  it("refuses the current head on a bare owner review of a carried head", async () => {
    const trail = await carriedTrail(
      context,
      scope,
      trailWith([ownerOn(OLD)]),
      record,
    );

    expect(gateFor(trail, HEAD, 42, rerun).ok).toBe(false);
  });
});
