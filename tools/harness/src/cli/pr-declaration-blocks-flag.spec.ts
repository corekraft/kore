import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  PR_DECLARATION_BLOCKS_FLAG,
  prDeclarationBlocksOn,
} from "./pr-declaration-blocks-flag.js";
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

describe("prDeclarationBlocksOn reads the pr-declaration-blocks flag", () => {
  it("is on when the local overlay turns pr-declaration-blocks on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await prDeclarationBlocksOn(context)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(context, "pr-declaration-blocks");
    expect(PR_DECLARATION_BLOCKS_FLAG).toBe("pr-declaration-blocks");
  });

  it("is off when the overlay has it off, so the audit reports and stays green", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await prDeclarationBlocksOn(context)).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad overlay"));
    expect(await prDeclarationBlocksOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("bad overlay"));
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new TypeError("bug"));
    await expect(prDeclarationBlocksOn(context)).rejects.toThrow("bug");
  });
});
