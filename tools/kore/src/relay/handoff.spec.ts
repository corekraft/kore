import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { withEnvironmentLock } from "../runtime/index.js";
import { keepHandoff, readHandoff } from "./handoff.js";

vi.mock("node:fs/promises");
vi.mock("../runtime/index.js");

const root = "/repo";
const slice = 10046;
const title = "Wayfinder Relay: keep the handoff of a turn";
const link = "https://github.com/corekraft/kore/issues/10046";
const handoffFile = join(root, ".kore", "state", "relay", "10046.txt");
const handoffFolder = join(root, ".kore", "state", "relay");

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
  vi.mocked(readFile).mockRejectedValue(withCode("ENOENT"));
  vi.mocked(withEnvironmentLock).mockImplementation(
    async (_root, _name, work) => await work(),
  );
});

test("takes the slice's own environment lock, waiting up to five seconds", async () => {
  await keepHandoff(root, slice, title, 3, "kept");

  expect(withEnvironmentLock).toHaveBeenCalledWith(
    root,
    "relay-handoff-10046",
    expect.any(Function),
    expect.objectContaining({
      waitMs: 5000,
      onRecover: expect.any(Function),
      onWait: expect.any(Function),
    }),
  );
});

test("reads and writes the handoff only while it holds the slice lock", async () => {
  const heldAt: boolean[] = [];
  let holding = false;
  vi.mocked(withEnvironmentLock).mockImplementation(
    async (_root, _name, work) => {
      holding = true;
      try {
        return await work();
      } finally {
        holding = false;
      }
    },
  );
  vi.mocked(readFile).mockImplementation(async () => {
    heldAt.push(holding);
    throw withCode("ENOENT");
  });
  vi.mocked(writeFile).mockImplementation(async () => {
    heldAt.push(holding);
  });
  vi.mocked(rename).mockImplementation(async () => {
    heldAt.push(holding);
  });

  await keepHandoff(root, slice, title, 3, "kept");

  expect(heldAt).toEqual([true, true, true]);
});

test("names the issue title, the cause and the link when the slice lock is not free", async () => {
  vi.mocked(withEnvironmentLock).mockRejectedValueOnce(
    new Error("another mutation is already running"),
  );

  const failure = keepHandoff(root, slice, title, 3, "blocked");
  await expect(failure).rejects.toThrow(
    `The handoff of "${title}" did not start: another mutation is already running`,
  );
  await expect(failure).rejects.toThrow(link);
  expect(writeFile).not.toHaveBeenCalled();
});

test("names the handoff, its link and the instruction in the wait and recovery messages", async () => {
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  vi.mocked(withEnvironmentLock).mockImplementation(
    async (_root, _name, work, options) => {
      options?.onWait?.("waiting for relay-handoff-10046");
      options?.onRecover?.("recovered a stale lock");
      return await work();
    },
  );

  let written = "";
  try {
    await keepHandoff(root, slice, title, 3, "kept");
    written = stderr.mock.calls.map(([text]) => String(text)).join("");
  } finally {
    stderr.mockRestore();
  }

  expect(written).toContain(
    `The handoff of "${title}" waits for its lock. waiting for relay-handoff-10046. ${link}`,
  );
  expect(written).toContain(`Recovered the lock of "${title}"`);
  expect(written).toContain(
    "Read the stored handoff before you keep a new one.",
  );
  expect(written).toContain(link);
});

test("passes a system error from the slice lock through unchanged", async () => {
  const denied = withCode("EACCES");
  vi.mocked(withEnvironmentLock).mockRejectedValueOnce(denied);

  await expect(keepHandoff(root, slice, title, 3, "blocked")).rejects.toBe(
    denied,
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses a keep when the slice lock cannot be taken, and writes nothing", async () => {
  vi.mocked(withEnvironmentLock).mockRejectedValueOnce(
    new Error("the lock is held by another call"),
  );

  await expect(keepHandoff(root, slice, title, 3, "blocked")).rejects.toThrow(
    "the lock is held by another call",
  );
  expect(writeFile).not.toHaveBeenCalled();
  expect(rename).not.toHaveBeenCalled();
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

test("keeps the stored handoff when the write fails part way", async () => {
  const disk = withCode("ENOSPC");
  vi.mocked(writeFile).mockRejectedValue(disk);

  await expect(keepHandoff(root, slice, title, 3, "e")).rejects.toBe(disk);
  expect(rename).not.toHaveBeenCalled();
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
  await expect(failure).rejects.toThrow(
    "If you have newer text, write it from that one and keep it as turn 5.",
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
