import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { keepHandoff, readHandoff } from "./handoff.js";

vi.mock("node:fs/promises");

const root = "/repo";
const slice = 10046;
const handoffFile = join(root, ".kore", "state", "relay", "10046.txt");
const handoffFolder = join(root, ".kore", "state", "relay");

function noFile(): NodeJS.ErrnoException {
  return Object.assign(new Error("ENOENT"), { code: "ENOENT" });
}

beforeEach(() => {
  vi.mocked(mkdir).mockResolvedValue(undefined);
  vi.mocked(writeFile).mockResolvedValue(undefined);
});

test("refuses a handoff of 1,001 characters and names the excess of 1", async () => {
  await expect(keepHandoff(root, slice, "a".repeat(1001))).rejects.toThrow(
    "1 over the limit of 1,000. Remove 1 character",
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("keeps a handoff of 1,000 characters and reads the same text back", async () => {
  const text = "b".repeat(1000);
  vi.mocked(readFile).mockResolvedValue(text);

  await keepHandoff(root, slice, text);
  expect(mkdir).toHaveBeenCalledWith(handoffFolder, { recursive: true });
  expect(writeFile).toHaveBeenCalledWith(handoffFile, text, "utf8");

  await expect(readHandoff(root, slice)).resolves.toBe(text);
  expect(readFile).toHaveBeenCalledWith(handoffFile, "utf8");
});

test("keeps the stored handoff when a longer one is refused", async () => {
  await expect(keepHandoff(root, slice, "c".repeat(1001))).rejects.toThrow(
    "1 over the limit",
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("counts an emoji as one character, so 1,000 of them are kept", async () => {
  const text = "😀".repeat(1000);

  await keepHandoff(root, slice, text);

  expect(writeFile).toHaveBeenCalledWith(handoffFile, text, "utf8");
});

test("reads no handoff before the first turn of a slice", async () => {
  vi.mocked(readFile).mockRejectedValue(noFile());

  await expect(readHandoff(root, slice)).resolves.toBeUndefined();
});

test("names the file when a handoff cannot be read for another reason", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("EACCES"), { code: "EACCES" }),
  );

  await expect(readHandoff(root, slice)).rejects.toThrow(
    `cannot read the handoff of slice 10046 at ${handoffFile}`,
  );
});

test("refuses a slice that is not a whole positive number", async () => {
  await expect(keepHandoff(root, 1.5, "d")).rejects.toThrow(
    "A slice is a whole number such as 10046, not 1.5",
  );
  await expect(readHandoff(root, 0)).rejects.toThrow(
    "A slice is a whole number such as 10046, not 0",
  );
  expect(writeFile).not.toHaveBeenCalled();
});
