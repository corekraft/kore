import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { repoOf, targetOf } from "./judge-shared.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const MAIN = "/main";
const BAD_VALUE_MESSAGE =
  '--repo takes owner/name, such as corekraft/kore; it got "bad value"';

function contextOf(
  options: Record<string, string | boolean> = {},
  origin = "https://github.com/corekraft/kore.git\n",
) {
  const run = vi
    .fn()
    .mockResolvedValue({ code: 0, stdout: origin, stderr: "" });
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  const context = contextWith({ runner: { run } }, options);
  return { context, run };
}

describe("judge repository from the --repo flag", () => {
  it("names the repository the flag gives, without reading the origin remote", async () => {
    const { context, run } = contextOf({ repo: "corekraft/undercurrent" });
    expect(await repoOf(context)).toBe("corekraft/undercurrent");
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a flag that is not owner/name with the helper's message", async () => {
    const { context } = contextOf({ repo: "bad value" });
    const failure = await repoOf(context).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as JudgeError).message).toBe(BAD_VALUE_MESSAGE);
  });
});

describe("judge repository target", () => {
  it("targets the origin repository in platform mode when no flag is given", async () => {
    const { context } = contextOf();
    expect(await targetOf(context)).toEqual({
      repo: "corekraft/kore",
      mode: "platform",
    });
  });

  it("targets a named repository in app mode when it is not the origin repository", async () => {
    const { context } = contextOf({ repo: "corekraft/undercurrent" });
    expect(await targetOf(context)).toEqual({
      repo: "corekraft/undercurrent",
      mode: "app",
    });
  });

  it("targets the named repository in platform mode when it is the origin repository", async () => {
    const { context } = contextOf({ repo: "corekraft/kore" });
    expect(await targetOf(context)).toEqual({
      repo: "corekraft/kore",
      mode: "platform",
    });
  });

  it("matches the origin repository without regard to letter case, since GitHub names do not differ by case", async () => {
    const { context } = contextOf({ repo: "Corekraft/KORE" });
    expect(await targetOf(context)).toEqual({
      repo: "Corekraft/KORE",
      mode: "platform",
    });
  });

  it("refuses a flag that is not owner/name with the helper's message", async () => {
    const { context } = contextOf({ repo: "bad value" });
    const failure = await targetOf(context).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as JudgeError).message).toBe(BAD_VALUE_MESSAGE);
  });
});
