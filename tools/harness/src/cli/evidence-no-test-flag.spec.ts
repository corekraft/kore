import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceNoTestFailsOn } from "./evidence-no-test-flag.js";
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

describe("evidenceNoTestFailsOn reads the evidence-no-test-fails flag", () => {
  it.each([true, false])("is %s as the local overlay has it", async (on) => {
    vi.mocked(localFlagOn).mockResolvedValue(on);
    expect(await evidenceNoTestFailsOn(context)).toBe(on);
    expect(localFlagOn).toHaveBeenCalledWith(context, "evidence-no-test-fails");
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, and names the cause, when the overlay cannot be read, so the run is only reported", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad overlay"));
    expect(await evidenceNoTestFailsOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("bad overlay"));
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new TypeError("bug"));
    await expect(evidenceNoTestFailsOn(context)).rejects.toThrow("bug");
  });
});
