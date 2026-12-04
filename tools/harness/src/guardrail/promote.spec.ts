import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { withMode } from "./edit.js";
import { requestEvidence, type Evidence } from "./evidence.js";
import { parseInventory, type Guardrail } from "./inventory.js";
import { GuardrailPromote } from "./promote.js";

vi.mock("../sender/index.js");
vi.mock("./edit.js");
vi.mock("./evidence.js");
vi.mock("./request.js", () => ({
  requestLabel: (rule: string, from: string, to: string) =>
    `${rule}:${from}>${to}`,
}));
vi.mock("./inventory.js", async (original) => ({
  ...(await original<typeof import("./inventory.js")>()),
  parseInventory: vi.fn(),
}));

const AUDIT: Guardrail = {
  rule: "bare-glob",
  kind: "bash",
  mode: "audit",
  owner: "o.ts",
};
const ENFORCE: Guardrail = { ...AUDIT, rule: "no-verify", mode: "enforce" };
const CLEAN: Evidence = {
  fired: 6,
  heeded: 6,
  overridden: 0,
  falsePositives: 0,
  classification: "promotable",
};

const writeInventory = vi.fn();
const syncDeny = vi.fn();
const comment = vi.fn();
const commented = vi.fn();
const activations = vi.fn();
const recordEvent = vi.fn();

const promoter = (guardrail: Guardrail = AUDIT, issue?: string) =>
  new GuardrailPromote({
    inventory: { guardrails: [guardrail] },
    inventoryText: "INVENTORY",
    idea: { number: "0224", ...(issue === "" ? {} : { issue: "224" }) },
    env: {},
    writeInventory,
    syncDeny,
    comment,
    commented,
    activations,
    recordEvent,
  });

const input = { rule: "bare-glob", scan: {}, falsePositives: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requestEvidence).mockReturnValue(CLEAN);
  vi.mocked(withMode).mockReturnValue("EDITED");
  vi.mocked(parseInventory).mockReturnValue({ guardrails: [] });
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body,
  }));
  recordEvent.mockResolvedValue({ ok: true });
  commented.mockResolvedValue(false);
  activations.mockResolvedValue([]);
});

describe("the loop's promotion of a guardrail", () => {
  it("enforces a guardrail whose audit window is clean, and records it", async () => {
    expect(await promoter().promote(input)).toMatchObject({
      promoted: true,
      evidence: CLEAN,
    });

    expect(requestEvidence).toHaveBeenCalledWith({}, "bare-glob", "audit", 0);
    expect(withMode).toHaveBeenCalledWith("INVENTORY", "bare-glob", "enforce");
    expect(writeInventory).toHaveBeenCalledWith("EDITED");
    expect(comment).toHaveBeenCalledWith(
      "224",
      expect.stringContaining("- False positives: 0"),
    );
    expect(recordEvent).toHaveBeenCalledWith("bare-glob:audit>enforce", "0224");
    expect(syncDeny).not.toHaveBeenCalled();
  });

  it.each([
    ["a false positive", { ...CLEAN, falsePositives: 1 }],
    [
      "an overridden warning",
      { ...CLEAN, overridden: 1, classification: "not-promotable" as const },
    ],
    [
      "too few warnings",
      { ...CLEAN, classification: "insufficient-evidence" as const },
    ],
  ])("leaves a guardrail with %s in audit", async (_name, evidence) => {
    vi.mocked(requestEvidence).mockReturnValue(evidence);

    expect(await promoter().promote(input)).toMatchObject({ promoted: false });

    expect(writeInventory).not.toHaveBeenCalled();
    expect(comment).not.toHaveBeenCalled();
    expect(recordEvent).not.toHaveBeenCalled();
  });

  it("never touches an enforced guardrail, however clean the evidence", async () => {
    await expect(
      promoter(ENFORCE).promote({ ...input, rule: "no-verify" }),
    ).rejects.toThrow("already in enforce mode");

    expect(writeInventory).not.toHaveBeenCalled();
    expect(withMode).not.toHaveBeenCalled();
  });

  it("refuses an unknown rule", async () => {
    await expect(
      promoter().promote({ ...input, rule: "nope" }),
    ).rejects.toThrow('No guardrail "nope"');
  });

  it("refuses an idea with no issue to say it on", async () => {
    await expect(promoter(AUDIT, "").promote(input)).rejects.toThrow(
      "no issue",
    );
    expect(writeInventory).not.toHaveBeenCalled();
  });
});

describe("the steps of a promotion", () => {
  it("regenerates the deny list for a deny rule", async () => {
    await promoter({ ...AUDIT, deny: ["Bash(x:*)"] }).promote(input);

    expect(syncDeny).toHaveBeenCalledWith({ guardrails: [] });
  });

  it("changes nothing when the comment cannot be signed", async () => {
    vi.mocked(signedBody).mockReturnValue({ error: "no sender" });

    await expect(promoter().promote(input)).rejects.toThrow("no sender");
    expect(writeInventory).not.toHaveBeenCalled();
  });

  it("keeps the rule in audit when the ledger rejects the event", async () => {
    recordEvent.mockResolvedValue({ ok: false, message: "bad ledger" });

    await expect(promoter().promote(input)).rejects.toThrow(
      "bare-glob stays in audit, since its ledger event was rejected: bad ledger",
    );
    expect(writeInventory).not.toHaveBeenCalled();
  });

  it("finishes a promotion that failed part way, saying and recording it once", async () => {
    writeInventory.mockRejectedValueOnce(new Error("disk full"));
    await expect(promoter().promote(input)).rejects.toThrow("disk full");
    commented.mockResolvedValue(true);
    activations.mockResolvedValue(["bare-glob:audit>enforce"]);

    expect(await promoter().promote(input)).toMatchObject({ promoted: true });

    expect(comment).toHaveBeenCalledTimes(1);
    expect(recordEvent).toHaveBeenCalledTimes(1);
    expect(writeInventory).toHaveBeenCalledTimes(2);
    expect(commented).toHaveBeenCalledWith(
      "224",
      "<!-- guardrail-promote: bare-glob:audit>enforce after 0 loosenings -->",
    );
  });

  it("records and says a promotion again after the owner loosened the rule", async () => {
    activations.mockResolvedValue([
      "bare-glob:audit>enforce",
      "bare-glob:enforce>audit",
    ]);

    await promoter().promote(input);

    expect(recordEvent).toHaveBeenCalledTimes(1);
    expect(commented).toHaveBeenCalledWith(
      "224",
      "<!-- guardrail-promote: bare-glob:audit>enforce after 1 loosenings -->",
    );
  });
});
