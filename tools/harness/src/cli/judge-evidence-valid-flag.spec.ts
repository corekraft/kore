import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  JUDGE_EVIDENCE_VALID_FLAG,
  judgeEvidenceValidOn,
} from "./judge-evidence-valid-flag.js";
import { localFlagOn } from "./pr-open-review.js";
import { fixture } from "./pr-open-support.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn:
    vi.fn<(context: CommandContext, flag: string) => Promise<boolean>>(),
}));

let stderr: ReturnType<typeof fixture>["stderr"];
let context: CommandContext;

beforeEach(() => {
  ({ context, stderr } = fixture({}));
});

describe("judgeEvidenceValidOn reads the judge-evidence-valid flag", () => {
  it("is on when the local overlay turns judge-evidence-valid on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await judgeEvidenceValidOn(context)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(context, "judge-evidence-valid");
    expect(JUDGE_EVIDENCE_VALID_FLAG).toBe("judge-evidence-valid");
  });

  it("is off when the overlay has it off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await judgeEvidenceValidOn(context)).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read, so the precheck still runs as today", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad overlay"));
    expect(await judgeEvidenceValidOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("bad overlay"));
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new TypeError("bug"));
    await expect(judgeEvidenceValidOn(context)).rejects.toThrow("bug");
  });
});
