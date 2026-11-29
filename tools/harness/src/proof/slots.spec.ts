import { describe, expect, it } from "vitest";
import { planSlots, type SlotCandidate } from "./slots.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const OLD = "ffffffffffffffffffffffffffffffffffffffff";

/** A candidate with a passing rehearsal at its current head and nothing shared with any other. */
function candidate(
  flag: string,
  overrides: Partial<SlotCandidate> = {},
): SlotCandidate {
  return {
    flag,
    head: HEAD,
    rehearsals: [{ flag, head: HEAD, passed: true }],
    openPulls: [{ number: 1, head: HEAD }],
    order: 0,
    files: [`src/${flag}.ts`],
    edges: [],
    objects: [`Deployment/kore/${flag}`],
    ...overrides,
  };
}

describe("planSlots: which flags take a slot", () => {
  it("gives a slot to a flag with a passing rehearsal at its current head", () => {
    expect(planSlots([candidate("ingress-agentgateway")])).toEqual({
      bringUps: [{ flags: ["ingress-agentgateway"] }],
      excluded: [],
    });
  });

  it("excludes a flag whose rehearsal at its head failed, naming that it did not pass", () => {
    const plan = planSlots([
      candidate("autoscaling-defaults", {
        rehearsals: [
          { flag: "autoscaling-defaults", head: HEAD, passed: false },
        ],
      }),
    ]);
    expect(plan.bringUps).toEqual([]);
    expect(plan.excluded).toEqual([
      expect.objectContaining({
        flag: "autoscaling-defaults",
        reason: expect.stringMatching(/failed/),
      }),
    ]);
  });

  it("excludes a stale rehearsal: one recorded at an older head than the current head", () => {
    const plan = planSlots([
      candidate("prometheus-disk-alerts", {
        rehearsals: [
          { flag: "prometheus-disk-alerts", head: OLD, passed: true },
        ],
      }),
    ]);
    expect(plan.bringUps).toEqual([]);
    expect(plan.excluded).toEqual([
      expect.objectContaining({
        flag: "prometheus-disk-alerts",
        reason: expect.stringMatching(/stale.*older head/),
      }),
    ]);
  });

  it("excludes a flag with no rehearsal record at all", () => {
    const plan = planSlots([candidate("suborg-tenancy", { rehearsals: [] })]);
    expect(plan.excluded).toEqual([
      expect.objectContaining({
        flag: "suborg-tenancy",
        reason: expect.stringMatching(/no rehearsal/),
      }),
    ]);
  });
});

describe("planSlots: the current head", () => {
  it("excludes a flag with no open pull request, since it has no current head", () => {
    const plan = planSlots([
      candidate("gateway-rollback-order", { head: undefined, openPulls: [] }),
    ]);
    expect(plan.bringUps).toEqual([]);
    expect(plan.excluded).toEqual([
      expect.objectContaining({
        flag: "gateway-rollback-order",
        reason: expect.stringMatching(/no open pull request/),
      }),
    ]);
  });

  it("names the competing open pull requests and says to close all but one when they reference the items at different heads", () => {
    const plan = planSlots([
      candidate("gateway-rollback-order", {
        head: undefined,
        openPulls: [
          { number: 4, head: HEAD },
          { number: 5, head: OLD },
        ],
      }),
    ]);
    expect(plan.excluded).toEqual([
      expect.objectContaining({
        flag: "gateway-rollback-order",
        reason: expect.stringMatching(
          /#4 at 0123456789ab, #5 at ffffffffffff.*close all but one/,
        ),
      }),
    ]);
    expect(plan.excluded[0]?.reason).not.toMatch(/no open pull request/);
  });
});

describe("planSlots: order", () => {
  it("puts the lower order first and breaks a tie by flag name, when no two flags can share a bring-up", () => {
    const shared = { files: ["src/shared.ts"] };
    const plan = planSlots([
      candidate("zeta", { ...shared, order: 1 }),
      candidate("beta", { ...shared, order: 0 }),
      candidate("alpha", { ...shared, order: 1 }),
    ]);
    expect(plan.bringUps).toEqual([
      { flags: ["beta"] },
      { flags: ["alpha"] },
      { flags: ["zeta"] },
    ]);
  });
});

describe("planSlots: batching", () => {
  it("batches flags whose files, edges and rendered objects are all disjoint", () => {
    const plan = planSlots([candidate("alpha"), candidate("beta")]);
    expect(plan.bringUps).toEqual([{ flags: ["alpha", "beta"] }]);
  });

  it("never batches more than three flags in one bring-up", () => {
    const plan = planSlots([
      candidate("alpha"),
      candidate("beta"),
      candidate("gamma"),
      candidate("delta"),
    ]);
    // Equal order, so the flag name breaks the tie: alpha, beta, delta, gamma.
    expect(plan.bringUps).toEqual([
      { flags: ["alpha", "beta", "delta"] },
      { flags: ["gamma"] },
    ]);
  });

  it("splits a batch when two flags' chains share a file", () => {
    const plan = planSlots([
      candidate("alpha", { files: ["src/shared.ts"] }),
      candidate("beta", { files: ["src/shared.ts"] }),
    ]);
    expect(plan.bringUps).toEqual([{ flags: ["alpha"] }, { flags: ["beta"] }]);
  });

  it("splits a batch when two flags' chains share an edge", () => {
    const plan = planSlots([
      candidate("alpha", { edges: ["#10>#11"] }),
      candidate("beta", { edges: ["#10>#11"] }),
    ]);
    expect(plan.bringUps).toEqual([{ flags: ["alpha"] }, { flags: ["beta"] }]);
  });

  it("splits a batch when two flags render an object with the same kind, namespace and name", () => {
    const plan = planSlots([
      candidate("alpha", { objects: ["Deployment/kore/shared"] }),
      candidate("beta", {
        objects: ["Deployment/kore/shared", "Service/kore/beta"],
      }),
    ]);
    expect(plan.bringUps).toEqual([{ flags: ["alpha"] }, { flags: ["beta"] }]);
  });

  it("does not batch a flag whose rendered objects are not recorded, since disjointness cannot be shown", () => {
    const plan = planSlots([
      candidate("alpha", { objects: undefined }),
      candidate("beta"),
    ]);
    expect(plan.bringUps).toEqual([{ flags: ["alpha"] }, { flags: ["beta"] }]);
  });

  it("keeps a flag that cannot share a bring-up for a later one, in its order", () => {
    const plan = planSlots([
      candidate("alpha", { files: ["src/shared.ts"] }),
      candidate("beta", { files: ["src/shared.ts"] }),
      candidate("gamma"),
    ]);
    expect(plan.bringUps).toEqual([
      { flags: ["alpha", "gamma"] },
      { flags: ["beta"] },
    ]);
  });
});
