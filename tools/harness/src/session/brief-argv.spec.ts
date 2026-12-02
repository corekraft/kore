import { beforeEach, describe, expect, it } from "vitest";
import { fakeFileSystem, type FakeFileSystem } from "./deps-support.js";
import { briefArgs, CALLER_INLINE_BRIEF_BYTES } from "./brief-argv.js";

let fs: FakeFileSystem;

beforeEach(() => {
  fs = fakeFileSystem();
  fs.writeFile.mockResolvedValue(undefined);
});

describe("briefArgs passes a brief that fits under the caller limit inline", () => {
  it("returns --brief with the brief as its value, writing no file", async () => {
    const brief = 'Say "hello"\nthen stop; $HOME is not expanded.';

    await expect(
      briefArgs(fs, "/repo", "pr42-reviewer", brief),
    ).resolves.toEqual(["--brief", brief]);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("keeps a brief of exactly the limit inline", async () => {
    const brief = "a".repeat(CALLER_INLINE_BRIEF_BYTES);

    await expect(
      briefArgs(fs, "/repo", "pr42-reviewer", brief),
    ).resolves.toEqual(["--brief", brief]);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("briefArgs moves a brief over the caller limit to a file under .kore/brief", () => {
  it.each([
    ["one byte over, in ASCII", "a".repeat(CALLER_INLINE_BRIEF_BYTES + 1)],
    [
      "over the limit in two-byte characters",
      "é".repeat(CALLER_INLINE_BRIEF_BYTES / 2 + 1),
    ],
    ["200000 bytes", "x".repeat(200_000)],
  ])(
    "writes the brief and passes --brief-file when it is %s",
    async (_, brief) => {
      await expect(
        briefArgs(fs, "/repo", "pr42-reviewer", brief),
      ).resolves.toEqual([
        "--brief-file",
        "/repo/.kore/brief/pr42-reviewer.task.md",
      ]);
      expect(fs.writeFile).toHaveBeenCalledExactlyOnceWith(
        "/repo/.kore/brief/pr42-reviewer.task.md",
        brief,
      );
    },
  );

  it("never returns an argv element that carries the brief itself", async () => {
    const args = await briefArgs(
      fs,
      "/repo",
      "pr42-reviewer",
      "x".repeat(200_000),
    );

    expect(args.every((arg) => Buffer.byteLength(arg) <= 128 * 1024)).toBe(
      true,
    );
  });
});
