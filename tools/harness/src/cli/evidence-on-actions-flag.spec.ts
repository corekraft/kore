import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  EVIDENCE_ON_ACTIONS_FLAG,
  evidenceOnActionsOn,
} from "./evidence-on-actions-flag.js";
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

describe("evidenceOnActionsOn reads the evidence-on-actions flag", () => {
  it("is on when the local overlay turns evidence-on-actions on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await evidenceOnActionsOn(context)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(context, "evidence-on-actions");
    expect(EVIDENCE_ON_ACTIONS_FLAG).toBe("evidence-on-actions");
  });

  it("is off when the overlay has it off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await evidenceOnActionsOn(context)).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read, so pr evidence still runs on this host", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad overlay"));
    expect(await evidenceOnActionsOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("bad overlay"));
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new TypeError("bug"));
    await expect(evidenceOnActionsOn(context)).rejects.toThrow("bug");
  });
});
