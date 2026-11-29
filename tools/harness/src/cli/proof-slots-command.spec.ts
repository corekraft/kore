import { beforeEach, describe, expect, it, vi } from "vitest";
import { planSlots, ProofError, type SlotPlan } from "../proof/index.js";
import type { CommandContext } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { proofSlotsRun } from "./proof-slots-command.js";
import { gatherSlots } from "./proof-slots-gather.js";

// Factory mocks: the gather reads GitHub and the planner is a unit of its own, so this spec runs only the command.
vi.mock("./proof-slots-gather.js", () => ({ gatherSlots: vi.fn() }));
vi.mock("../proof/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../proof/index.js")>()),
  planSlots: vi.fn(),
}));

const planMock = vi.mocked(planSlots);

function contextOf(json = false) {
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const context: CommandContext = contextWith(
    {
      runner: { run: vi.fn() },
      root: () => Promise.resolve("/repo"),
      fs: {},
      clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
      stdout,
      stderr,
    },
    {},
    json,
  );
  return { context, stdout, stderr };
}

function planOf(plan: SlotPlan): void {
  planMock.mockReturnValue(plan);
}

describe("proof slots: the bring-up order as text", () => {
  beforeEach(() => {
    vi.mocked(gatherSlots).mockResolvedValue([]);
  });

  it("prints each bring-up on its own numbered line, in order, and exits 0", async () => {
    planOf({
      bringUps: [
        { flags: ["ingress-agentgateway"] },
        { flags: ["suborg-tenancy"] },
      ],
      excluded: [],
    });
    const { context, stdout } = contextOf();
    await expect(proofSlotsRun(context)).resolves.toBe(0);
    expect(stdout.mock.calls[0]?.[0]).toBe(
      "kore-vps bring-up order:\n1. ingress-agentgateway\n2. suborg-tenancy\n",
    );
  });

  it("names a shared bring-up and the one-at-a-time re-run order if it fails", async () => {
    planOf({
      bringUps: [{ flags: ["alpha", "beta"] }],
      excluded: [],
    });
    const { context, stdout } = contextOf();
    await proofSlotsRun(context);
    expect(stdout.mock.calls[0]?.[0]).toMatch(
      /1\. alpha, beta \(shared bring-up; if it fails, re-run one at a time in this order: alpha, beta\)/,
    );
  });

  it("says no flag takes a slot when none has a passing rehearsal at its head", async () => {
    planOf({ bringUps: [], excluded: [] });
    const { context, stdout } = contextOf();
    await proofSlotsRun(context);
    expect(stdout.mock.calls[0]?.[0]).toMatch(
      /^No flag takes a slot: none has a passing rehearsal at its current head\./,
    );
  });

  it("names each flag left out and why it takes no slot", async () => {
    planOf({
      bringUps: [],
      excluded: [
        { flag: "suborg-tenancy", reason: "it has no rehearsal record" },
      ],
    });
    const { context, stdout } = contextOf();
    await proofSlotsRun(context);
    expect(stdout.mock.calls[0]?.[0]).toContain(
      "Not in a slot:\n  suborg-tenancy: it has no rehearsal record\n",
    );
  });
});

describe("proof slots: the bring-up order as JSON", () => {
  it("gives each bring-up its flags, whether it is shared, and each excluded flag with its reason", async () => {
    planOf({
      bringUps: [{ flags: ["alpha", "beta"] }, { flags: ["gamma"] }],
      excluded: [{ flag: "delta", reason: "its rehearsal failed" }],
    });
    const { context, stdout } = contextOf(true);
    await proofSlotsRun(context);
    expect(JSON.parse(stdout.mock.calls[0]?.[0] ?? "{}")).toEqual({
      bringUps: [
        { flags: ["alpha", "beta"], shared: true },
        { flags: ["gamma"], shared: false },
      ],
      excluded: [{ flag: "delta", reason: "its rehearsal failed" }],
    });
  });
});

describe("proof slots: refusals", () => {
  it("names the refusal on stderr and exits 1, since nothing could be read", async () => {
    vi.mocked(gatherSlots).mockRejectedValue(
      new ProofError("The rehearsal record x.json is not JSON. Delete it."),
    );
    const { context, stderr, stdout } = contextOf();
    await expect(proofSlotsRun(context)).resolves.toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "The rehearsal record x.json is not JSON. Delete it.\n",
    );
    expect(stdout).not.toHaveBeenCalled();
  });

  it("wraps the refusal in JSON when --json is set", async () => {
    vi.mocked(gatherSlots).mockRejectedValue(new ProofError("no ranking"));
    const { context, stderr } = contextOf(true);
    await expect(proofSlotsRun(context)).resolves.toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      '{"error":"no ranking"}\n' + "no ranking\n",
    );
  });

  it("rethrows an error it does not expect, rather than reporting it as a refusal", async () => {
    vi.mocked(gatherSlots).mockRejectedValue(new TypeError("a bug"));
    const { context } = contextOf();
    await expect(proofSlotsRun(context)).rejects.toThrow(TypeError);
  });
});
