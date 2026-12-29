import { describe, expect, it, vi } from "vitest";
import { applyChecklist, precheck } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { reportOf } from "./judge-command-support.js";
import { withEvidence } from "./judge-evidence.js";
import { guardSelfChange } from "./judge-self-change.js";
import { checkedPrecheck } from "./judge-shared.js";

vi.mock("node:path");
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  applyChecklist: vi.fn(),
  charterGuardOn: vi.fn(),
  mergedResultGateOn: vi.fn(),
  modesFrom: vi.fn(),
  precheck: vi.fn(),
}));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  readInventory: vi.fn(() => Promise.resolve({ guardrails: [] })),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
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
      appFlagRefusals: "audit",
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
