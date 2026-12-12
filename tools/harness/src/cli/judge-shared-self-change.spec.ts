import { describe, expect, it, vi } from "vitest";
import { applyChecklist, precheck } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { reportOf } from "./judge-command-support.js";
import { withEvidence } from "./judge-evidence.js";
import { guardSelfChange } from "./judge-self-change.js";
import { checkedPrecheck } from "./judge-shared.js";

vi.mock("node:path");
vi.mock("../decision/index.js", () => ({ parseWriterMarker: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  JudgeError: class extends Error {},
  UPSTREAM_RULE: "judge-upstream-gate",
  applyChecklist: vi.fn(),
  charterGuardOn: vi.fn(),
  guardCharter: vi.fn(),
  modesFrom: vi.fn(),
  precheck: vi.fn(),
  reviewersFor: vi.fn(),
  upstreamGateModeOf: vi.fn(() => "audit"),
}));
vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class extends Error {},
  INVENTORY_PATH: ".claude/guardrails.yaml",
  readInventory: vi.fn(() => Promise.resolve({ guardrails: [] })),
}));
vi.mock("../runtime/index.js", () => ({
  CommandError: class extends Error {},
  bundleMainRoot: vi.fn(() => Promise.resolve("/main")),
}));
vi.mock("./judge-evidence.js");
vi.mock("./judge-self-change.js");

describe("judge checked precheck and the self-change gate", () => {
  it("returns what the self-change gate makes of the applied report", async () => {
    const applied = reportOf();
    const guarded = reportOf({ ok: false });
    vi.mocked(precheck).mockResolvedValue(reportOf());
    vi.mocked(withEvidence).mockResolvedValue(reportOf());
    vi.mocked(applyChecklist).mockReturnValue(applied);
    vi.mocked(guardSelfChange).mockResolvedValue(guarded);
    const c = contextWith({ fs: {} }, {}, false);

    expect(await checkedPrecheck(c, "/r", "o/k", 42, ["bot"])).toBe(guarded);
    expect(precheck).toHaveBeenCalledWith(c, "/r", "o/k", 42, ["bot"], {
      upstreamGate: "audit",
      ownerStop: expect.any(Function),
      readWriter: expect.any(Function),
    });
    expect(guardSelfChange).toHaveBeenCalledWith(
      c,
      { root: "/r", repo: "o/k", reviewers: ["bot"] },
      applied,
    );
  });
});
