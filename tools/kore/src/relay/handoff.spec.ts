import type { Stats } from "node:fs";
import {
  mkdir,
  readFile,
  rename,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { keepHandoff, readHandoff } from "./handoff.js";

vi.mock("node:fs/promises");

const root = "/repo";
const slice = 10046;
const title = "Wayfinder Relay: keep the handoff of a turn";
const link = "https://github.com/corekraft/kore/issues/10046";
const handoffFile = join(root, ".kore", "state", "relay", "10046.txt");
const handoffFolder = join(root, ".kore", "state", "relay");
const lockFolder = `${handoffFile}.lock`;

function withCode(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

function stored(turn: number, text: string): string {
  return JSON.stringify({ turn, text });
}

function tempWritten(call: number): string {
  const path = vi.mocked(writeFile).mock.calls[call]?.[0];
  if (typeof path !== "string") {
    throw new Error(`no write at call ${call}`);
  }
  return path;
}

beforeEach(() => {
  vi.mocked(mkdir).mockResolvedValue(undefined);
  vi.mocked(writeFile).mockResolvedValue(undefined);
  vi.mocked(rename).mockResolvedValue(undefined);
  vi.mocked(rmdir).mockResolvedValue(undefined);
  vi.mocked(stat).mockRejectedValue(withCode("ENOENT"));
  vi.mocked(readFile).mockRejectedValue(withCode("ENOENT"));
});

test("refuses a handoff of 1,001 characters and names the excess of 1", async () => {
  const failure = keepHandoff(root, slice, title, 3, "a".repeat(1001));
  await expect(failure).rejects.toThrow(
    "1 over the limit of 1,000. Remove 1 character",
  );
  await expect(failure).rejects.toThrow(link);
  expect(writeFile).not.toHaveBeenCalled();
});

test("keeps a handoff of 1,000 characters with its turn and reads the same text back", async () => {
  const text = "b".repeat(1000);
  vi.mocked(readFile).mockResolvedValue(stored(3, text));

  await keepHandoff(root, slice, title, 3, text);
  expect(mkdir).toHaveBeenCalledWith(handoffFolder, { recursive: true });
  expect(writeFile).toHaveBeenCalledWith(
    tempWritten(0),
    stored(3, text),
    "utf8",
  );
  expect(rename).toHaveBeenCalledWith(tempWritten(0), handoffFile);

  await expect(readHandoff(root, slice, title)).resolves.toBe(text);
});

test("keeps the stored handoff when a longer one is refused", async () => {
  await expect(
    keepHandoff(root, slice, title, 3, "c".repeat(1001)),
  ).rejects.toThrow("1 over the limit");
  expect(writeFile).not.toHaveBeenCalled();
  expect(rename).not.toHaveBeenCalled();
});

test("keeps the stored handoff when the write fails part way", async () => {
  const disk = withCode("ENOSPC");
  vi.mocked(writeFile).mockRejectedValue(disk);

  await expect(keepHandoff(root, slice, title, 3, "e")).rejects.toBe(disk);
  expect(rename).not.toHaveBeenCalled();
});

test("releases the slice lock when the write fails part way", async () => {
  vi.mocked(writeFile).mockRejectedValue(withCode("ENOSPC"));

  await expect(keepHandoff(root, slice, title, 3, "e")).rejects.toThrow(
    "ENOSPC",
  );
  expect(rmdir).toHaveBeenCalledWith(lockFolder);
});

test("finishes the same handoff when a stopped write is run again", async () => {
  vi.mocked(writeFile).mockRejectedValueOnce(withCode("ENOSPC"));

  await expect(keepHandoff(root, slice, title, 3, "h")).rejects.toThrow(
    "ENOSPC",
  );
  await keepHandoff(root, slice, title, 3, "h");

  expect(rename).toHaveBeenCalledTimes(1);
  expect(writeFile).toHaveBeenLastCalledWith(
    tempWritten(1),
    stored(3, "h"),
    "utf8",
  );
  expect(rename).toHaveBeenCalledWith(tempWritten(1), handoffFile);
});

test("counts an emoji as one character, so 1,000 of them are kept", async () => {
  const text = "😀".repeat(1000);

  await keepHandoff(root, slice, title, 3, text);

  expect(writeFile).toHaveBeenCalledWith(
    tempWritten(0),
    stored(3, text),
    "utf8",
  );
  expect(rename).toHaveBeenCalledWith(tempWritten(0), handoffFile);
});

test("gives each write its own temporary file, so two calls never share one", async () => {
  await keepHandoff(root, slice, title, 3, "f");
  await keepHandoff(root, slice, title, 3, "g");

  expect(tempWritten(0)).not.toBe(tempWritten(1));
  expect(tempWritten(1)).toMatch(/\.tmp$/);
  expect(rename).toHaveBeenLastCalledWith(tempWritten(1), handoffFile);
});

test("takes the slice lock before it reads the stored turn", async () => {
  await keepHandoff(root, slice, title, 3, "first");

  const lock = vi.mocked(mkdir).mock.invocationCallOrder[1];
  const read = vi.mocked(readFile).mock.invocationCallOrder[0];
  expect(mkdir).toHaveBeenNthCalledWith(2, lockFolder);
  expect(lock).toBeLessThan(read ?? Infinity);
  expect(rmdir).toHaveBeenCalledWith(lockFolder);
});

test("waits for another call's lock, then checks the stored turn again", async () => {
  vi.mocked(mkdir)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(withCode("EEXIST"))
    .mockResolvedValueOnce(undefined);
  vi.mocked(readFile).mockResolvedValue(stored(4, "newer"));

  await expect(keepHandoff(root, slice, title, 3, "older")).rejects.toThrow(
    "from turn 4, newer than turn 3, so this call is late",
  );
  expect(writeFile).not.toHaveBeenCalled();
  expect(rmdir).toHaveBeenCalledWith(lockFolder);
});

test("takes over a slice lock that a stopped call left behind", async () => {
  const twoMinutesAgo = Date.now() - 120_000;
  vi.mocked(mkdir)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(withCode("EEXIST"))
    .mockResolvedValueOnce(undefined);
  vi.mocked(stat).mockResolvedValue({ mtimeMs: twoMinutesAgo } as Stats);

  await keepHandoff(root, slice, title, 3, "kept");

  expect(rename).toHaveBeenCalledWith(lockFolder, expect.any(String));
  expect(writeFile).toHaveBeenCalledWith(
    tempWritten(0),
    stored(3, "kept"),
    "utf8",
  );
  expect(rename).toHaveBeenLastCalledWith(tempWritten(0), handoffFile);
});

test("does not take over a slice lock that is still fresh", async () => {
  vi.mocked(mkdir).mockImplementation(async (path) => {
    if (path === lockFolder) {
      throw withCode("EEXIST");
    }
  });
  vi.mocked(stat).mockResolvedValue({ mtimeMs: Date.now() } as Stats);

  await expect(keepHandoff(root, slice, title, 3, "blocked")).rejects.toThrow(
    `The handoff of "${title}" is held by another call`,
  );
  expect(rename).not.toHaveBeenCalledWith(lockFolder, expect.any(String));
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses a call when another call keeps the slice lock", async () => {
  vi.mocked(mkdir).mockImplementation(async (path) => {
    if (path === lockFolder) {
      throw withCode("EEXIST");
    }
  });

  const failure = keepHandoff(root, slice, title, 3, "blocked");
  await expect(failure).rejects.toThrow(
    `The handoff of "${title}" is held by another call`,
  );
  await expect(failure).rejects.toThrow(
    "If no call runs, the lock clears itself after one minute.",
  );
  await expect(failure).rejects.toThrow(link);
  expect(writeFile).not.toHaveBeenCalled();
  expect(rmdir).not.toHaveBeenCalled();
});

test("accepts a turn sent twice and keeps one handoff for it", async () => {
  vi.mocked(readFile)
    .mockRejectedValueOnce(withCode("ENOENT"))
    .mockResolvedValueOnce(stored(3, "same"));

  await keepHandoff(root, slice, title, 3, "same");
  await expect(
    keepHandoff(root, slice, title, 3, "same"),
  ).resolves.toBeUndefined();

  expect(rename).toHaveBeenNthCalledWith(1, tempWritten(0), handoffFile);
  expect(rename).toHaveBeenNthCalledWith(2, tempWritten(1), handoffFile);
});

test("refuses other text for a turn already stored, and keeps the stored text", async () => {
  vi.mocked(readFile).mockResolvedValue(stored(3, "first"));

  const failure = keepHandoff(root, slice, title, 3, "correction");
  await expect(failure).rejects.toThrow(
    `The stored handoff of "${title}" is turn 3 with other text. Keep the new text as turn 4.`,
  );
  await expect(failure).rejects.toThrow(link);
  expect(writeFile).not.toHaveBeenCalled();
  expect(rename).not.toHaveBeenCalled();
});

test("refuses a turn sent late and keeps the newer handoff", async () => {
  vi.mocked(readFile).mockResolvedValue(stored(4, "newer"));

  const failure = keepHandoff(root, slice, title, 3, "older");
  await expect(failure).rejects.toThrow(
    `from turn 4, newer than turn 3, so this call is late`,
  );
  await expect(failure).rejects.toThrow(link);
  expect(writeFile).not.toHaveBeenCalled();
  expect(rename).not.toHaveBeenCalled();
});

test("reads no handoff before the first turn of a slice", async () => {
  await expect(readHandoff(root, slice, title)).resolves.toBeUndefined();
});

test("names the issue title and the permission when a handoff cannot be read", async () => {
  const denied = withCode("EACCES");
  vi.mocked(readFile).mockRejectedValue(denied);

  const failure = readHandoff(root, slice, title);
  await expect(failure).rejects.toThrow(
    `cannot read the handoff of "${title}" at ${handoffFile}`,
  );
  await expect(failure).rejects.toThrow(
    "Check that this user can read the file",
  );
  await expect(failure).rejects.toThrow(link);
  await expect(failure).rejects.toMatchObject({ cause: denied });
});

test("passes on a read error that is not a permission problem", async () => {
  const broken = withCode("EISDIR");
  vi.mocked(readFile).mockRejectedValue(broken);

  await expect(readHandoff(root, slice, title)).rejects.toBe(broken);
});

test("names the issue title when the stored handoff is not a record", async () => {
  for (const raw of ["plain text, not a record", "{}"]) {
    vi.mocked(readFile).mockResolvedValue(raw);
    await expect(readHandoff(root, slice, title)).rejects.toThrow(
      `the handoff of "${title}" at ${handoffFile} is not a handoff record. Remove the file, then keep the handoff again. ${link}`,
    );
  }
});

test("refuses a slice that is not a whole positive number", async () => {
  await expect(keepHandoff(root, 1.5, title, 3, "d")).rejects.toThrow(
    "A slice is the whole number of its issue, not 1.5",
  );
  await expect(readHandoff(root, 0, title)).rejects.toThrow(
    "A slice is the whole number of its issue, not 0",
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses a turn that is not a whole number from 1", async () => {
  await expect(keepHandoff(root, slice, title, 0, "d")).rejects.toThrow(
    "A turn is a whole number from 1, not 0. Pass the number of this turn.",
  );
  expect(writeFile).not.toHaveBeenCalled();
});
