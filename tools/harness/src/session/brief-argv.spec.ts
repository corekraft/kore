import { beforeEach, describe, expect, it } from "vitest";
import { fakeFileSystem, type FakeFileSystem } from "./deps-support.js";
import { briefFlags } from "./brief-argv.js";
import { INLINE_BRIEF_BYTES } from "./spawn-hc-brief.js";

// A caller that starts `session spawn` writes a brief over the inline limit to a file and names it with --brief-file,
// so no argv element of the spawn carries more than one kernel argument (#3037).

const ROOT = "/repo";
const NAME = "pr42-reviewer";
const FILE = "/repo/.kore/brief/pr42-reviewer.task.md";

let fs: FakeFileSystem;

beforeEach(() => {
  fs = fakeFileSystem();
  fs.writeFile.mockResolvedValue(undefined);
});

describe("briefFlags passes a brief that fits one argv element inline", () => {
  it("returns --brief with the brief as it is, writing no file", async () => {
    const brief = 'Say "hello"\nthen stop; $HOME is not expanded.';

    await expect(briefFlags(fs, ROOT, NAME, brief)).resolves.toEqual([
      "--brief",
      brief,
    ]);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("keeps a brief of exactly the limit inline", async () => {
    const brief = "a".repeat(INLINE_BRIEF_BYTES);

    await expect(briefFlags(fs, ROOT, NAME, brief)).resolves.toEqual([
      "--brief",
      brief,
    ]);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("briefFlags writes a brief over the limit to a file and names it with --brief-file", () => {
  it("writes a 200 000 byte brief under the root's .kore/brief and passes only --brief-file", async () => {
    const brief = "x".repeat(200_000);

    await expect(briefFlags(fs, ROOT, NAME, brief)).resolves.toEqual([
      "--brief-file",
      FILE,
    ]);
    expect(fs.writeFile).toHaveBeenCalledExactlyOnceWith(FILE, brief);
  });

  it("counts bytes, not characters, when a brief one byte over the limit has two-byte characters", async () => {
    const brief = "é".repeat(INLINE_BRIEF_BYTES / 2 + 1);

    await expect(briefFlags(fs, ROOT, NAME, brief)).resolves.toEqual([
      "--brief-file",
      FILE,
    ]);
    expect(fs.writeFile).toHaveBeenCalledExactlyOnceWith(FILE, brief);
  });
});
