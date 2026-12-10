import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readAppliedCommit } from "./applied-commit.js";
import { HostUpdateReadError } from "./read-error.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

const PATH = "state/host-update/applied-commit";
const SHA = "0123456789abcdef0123456789abcdef01234567";

const failingWith = (code: string) => Object.assign(new Error(code), { code });

describe("readAppliedCommit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reads the file as UTF-8 text", async () => {
    vi.mocked(readFile).mockResolvedValue(`${SHA}\n`);
    await readAppliedCommit(PATH);
    expect(readFile).toHaveBeenCalledWith(PATH, "utf8");
  });

  it("returns a 40-character hash that ends with a newline", async () => {
    vi.mocked(readFile).mockResolvedValue(`${SHA}\n`);
    await expect(readAppliedCommit(PATH)).resolves.toBe(SHA);
  });

  it("gives undefined for a missing file", async () => {
    vi.mocked(readFile).mockRejectedValue(failingWith("ENOENT"));
    await expect(readAppliedCommit(PATH)).resolves.toBeUndefined();
  });

  it("gives undefined for an empty file", async () => {
    vi.mocked(readFile).mockResolvedValue("\n");
    await expect(readAppliedCommit(PATH)).resolves.toBeUndefined();
  });

  it.each([
    ["other text", "not a commit\n"],
    ["a hash one character short", `${SHA.slice(1)}\n`],
    ["a hash one character long", `${SHA}0\n`],
    ["an upper-case hash", `${SHA.toUpperCase()}\n`],
  ])("gives undefined for %s", async (_case, text) => {
    vi.mocked(readFile).mockResolvedValue(text);
    await expect(readAppliedCommit(PATH)).resolves.toBeUndefined();
  });

  it("throws a read error that names the file, the error code and the fix when the file is denied", async () => {
    vi.mocked(readFile).mockRejectedValue(failingWith("EACCES"));
    const failure = readAppliedCommit(PATH);
    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow(
      `could not read the applied commit file ${PATH} (EACCES); make it a file the updater user can read`,
    );
  });

  it("keeps the original file error as the cause of the read error", async () => {
    const denied = failingWith("EACCES");
    vi.mocked(readFile).mockRejectedValue(denied);
    const failure = readAppliedCommit(PATH);
    await expect(failure).rejects.toMatchObject({ cause: denied });
  });

  it("throws an error with no error code again, unchanged", async () => {
    const unexpected = new Error("the disk fell over");
    vi.mocked(readFile).mockRejectedValue(unexpected);
    const failure = readAppliedCommit(PATH);
    await expect(failure).rejects.toBe(unexpected);
    await expect(failure).rejects.not.toBeInstanceOf(HostUpdateReadError);
  });

  it("throws a value that is not an error, unchanged", async () => {
    vi.mocked(readFile).mockRejectedValue("disk fell over");
    await expect(readAppliedCommit(PATH)).rejects.toBe("disk fell over");
  });
});
