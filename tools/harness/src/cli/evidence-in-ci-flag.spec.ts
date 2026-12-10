import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { EVIDENCE_IN_CI_FLAG, evidenceInCiOn } from "./evidence-in-ci-flag.js";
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

describe("evidenceInCiOn reads the evidence-in-ci flag", () => {
  it("is on when the local overlay turns evidence-in-ci on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await evidenceInCiOn(context)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(context, "evidence-in-ci");
    expect(EVIDENCE_IN_CI_FLAG).toBe("evidence-in-ci");
  });

  it("is off when the overlay has it off, so pr open runs its checks on this host as on main", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await evidenceInCiOn(context)).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad overlay"));
    expect(await evidenceInCiOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("bad overlay"));
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("evidence-in-ci was not read"),
    );
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new TypeError("bug"));
    await expect(evidenceInCiOn(context)).rejects.toThrow("bug");
  });
});
