import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import {
  bundleMainRoot,
  readRepository,
  type RepositoryFlag,
} from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { appModeOf, repoOf, targetOf } from "./judge-target.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
  readRepository: vi.fn(),
}));

const MAIN = "/main";
const ORIGIN_REMOTE = "https://github.com/corekraft/kore.git\n";
const HELPER_MESSAGE =
  '--repo takes owner/name, such as corekraft/kore; it got "bad value"';

function contextOf(flag: RepositoryFlag, origin = ORIGIN_REMOTE) {
  const run = vi
    .fn()
    .mockResolvedValue({ code: 0, stdout: origin, stderr: "" });
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  vi.mocked(readRepository).mockReturnValue(flag);
  const context = contextWith({ runner: { run }, env: {} }, {});
  return { context, run };
}

const named = (value: string): RepositoryFlag => ({ ok: true, value });
const absent: RepositoryFlag = { ok: true, value: undefined };
const refused: RepositoryFlag = { ok: false, error: HELPER_MESSAGE };

describe("judge repoOf names the repository a command reads", () => {
  it("reads the --repo flag from the command's options", async () => {
    const { context } = contextOf(named("corekraft/undercurrent"));
    await repoOf(context);
    expect(readRepository).toHaveBeenCalledWith(context.options);
  });

  it("returns the named repository without reading the origin remote", async () => {
    const { context, run } = contextOf(named("corekraft/undercurrent"));
    expect(await repoOf(context)).toBe("corekraft/undercurrent");
    expect(run).not.toHaveBeenCalled();
  });

  it("returns the origin repository when no flag is given", async () => {
    const { context, run } = contextOf(absent);
    expect(await repoOf(context)).toBe("corekraft/kore");
    expect(run.mock.calls).toContainEqual([
      "git",
      ["remote", "get-url", "origin"],
      { cwd: MAIN, env: {} },
    ]);
  });

  it("refuses a flag the helper rejects, with the helper's message", async () => {
    const { context } = contextOf(refused);
    const failure = await repoOf(context).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as JudgeError).message).toBe(HELPER_MESSAGE);
  });
});

describe("judge targetOf names the repository, its mode and the platform origin", () => {
  it("targets the origin repository in platform mode when no flag is given", async () => {
    const { context } = contextOf(absent);
    expect(await targetOf(context)).toEqual({
      repo: "corekraft/kore",
      mode: "platform",
      origin: "corekraft/kore",
    });
  });

  it("targets a named repository in app mode when it is not the origin repository", async () => {
    const { context } = contextOf(named("corekraft/undercurrent"));
    expect(await targetOf(context)).toEqual({
      repo: "corekraft/undercurrent",
      mode: "app",
      origin: "corekraft/kore",
    });
  });

  it("targets the named repository in platform mode when it is the origin repository", async () => {
    const { context } = contextOf(named("corekraft/kore"));
    expect(await targetOf(context)).toEqual({
      repo: "corekraft/kore",
      mode: "platform",
      origin: "corekraft/kore",
    });
  });

  it("matches the origin repository without regard to letter case, since GitHub names do not differ by case", async () => {
    const { context } = contextOf(named("Corekraft/KORE"));
    expect(await targetOf(context)).toEqual({
      repo: "Corekraft/KORE",
      mode: "platform",
      origin: "corekraft/kore",
    });
  });

  it("reads the origin remote once, so the platform repository and the target share one read", async () => {
    const { context, run } = contextOf(named("corekraft/undercurrent"));
    await targetOf(context);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses a flag the helper rejects, with the helper's message", async () => {
    const { context } = contextOf(refused);
    const failure = await targetOf(context).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as JudgeError).message).toBe(HELPER_MESSAGE);
  });
});

describe("judge appModeOf is true only for a named repository other than origin", () => {
  it("is false without reading the origin remote when no flag is given", async () => {
    const { context, run } = contextOf(absent);
    expect(await appModeOf(context)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("is false when the flag names the origin repository, in any letter case", async () => {
    const { context } = contextOf(named("Corekraft/KORE"));
    expect(await appModeOf(context)).toBe(false);
  });

  it("is true when the flag names another repository", async () => {
    const { context } = contextOf(named("corekraft/undercurrent"));
    expect(await appModeOf(context)).toBe(true);
  });

  it("refuses a flag the helper rejects, with the helper's message", async () => {
    const { context } = contextOf(refused);
    const failure = await appModeOf(context).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as JudgeError).message).toBe(HELPER_MESSAGE);
  });
});
