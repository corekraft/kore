import { beforeEach, expect, test, vi } from "vitest";
import {
  createCanaryLogWriter,
  type CanaryLogFileSystem,
} from "./canary-log.js";
import { serializeCanaryRecord, type CanaryRecord } from "./canary-record.js";

vi.mock("./canary-record.js", () => ({
  serializeCanaryRecord: vi.fn(),
}));

const DIRECTORY = "/var/canary";
const READ_ONLY = 0o444;
const WRITABLE = 0o644;

interface FakeFile {
  mode: number;
  lines: string[];
}

interface FakeCall {
  method: keyof CanaryLogFileSystem;
  args: unknown[];
}

function fakeFileSystem(initial: Record<string, FakeFile> = {}) {
  const files = new Map<string, FakeFile>(Object.entries(initial));
  const calls: FakeCall[] = [];
  const fileSystem: CanaryLogFileSystem = {
    async appendLine(directory, name, line) {
      calls.push({ method: "appendLine", args: [directory, name, line] });
      const file = files.get(name) ?? { mode: WRITABLE, lines: [] };
      if ((file.mode & 0o200) === 0) {
        throw new Error(`EACCES: ${name} is read-only`);
      }
      file.lines.push(line);
      files.set(name, file);
    },
    async list(directory) {
      calls.push({ method: "list", args: [directory] });
      return [...files].map(([name, file]) => ({ name, mode: file.mode }));
    },
    async setMode(directory, name, mode) {
      calls.push({ method: "setMode", args: [directory, name, mode] });
      const file = files.get(name);
      if (file === undefined) {
        throw new Error(`ENOENT: ${name}`);
      }
      file.mode = mode;
    },
  };
  return { fileSystem, files, calls };
}

function movingClock(initial: string) {
  let current = new Date(initial);
  return {
    clock: { now: () => current },
    set: (instant: string) => {
      current = new Date(instant);
    },
  };
}

function recordAt(minute: string): CanaryRecord {
  return {
    minute,
    results: { page: null, tileWrite: null, tileRead: null, stream: null },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  };
}

function writerAt(fileSystem: CanaryLogFileSystem, instant: string) {
  const { clock } = movingClock(instant);
  return createCanaryLogWriter({ directory: DIRECTORY, fileSystem, clock });
}

beforeEach(() => {
  vi.mocked(serializeCanaryRecord).mockImplementation(
    (record) => `record ${record.minute}`,
  );
});

test("two records on the same UTC day append two lines to one file", async () => {
  const { fileSystem, files } = fakeFileSystem();
  const writer = writerAt(fileSystem, "2026-12-06T10:16:00.000Z");

  await writer.write(recordAt("2026-12-06T10:15Z"));
  await writer.write(recordAt("2026-12-06T10:16Z"));

  expect([...files.keys()]).toEqual(["2026-12-06"]);
  expect(files.get("2026-12-06")?.lines).toEqual([
    "record 2026-12-06T10:15Z",
    "record 2026-12-06T10:16Z",
  ]);
});

test("the first record of a new UTC day creates a new file", async () => {
  const { fileSystem, files } = fakeFileSystem();
  const { clock, set } = movingClock("2026-12-06T23:59:00.000Z");
  const writer = createCanaryLogWriter({
    directory: DIRECTORY,
    fileSystem,
    clock,
  });

  await writer.write(recordAt("2026-12-06T23:59Z"));
  set("2026-12-07T00:00:00.000Z");
  await writer.write(recordAt("2026-12-07T00:00Z"));

  expect([...files.keys()]).toEqual(["2026-12-06", "2026-12-07"]);
  expect(files.get("2026-12-07")?.lines).toEqual(["record 2026-12-07T00:00Z"]);
});

test("the rollover sets each earlier day file to mode 0o444", async () => {
  const { fileSystem, files } = fakeFileSystem();
  const { clock, set } = movingClock("2026-12-06T23:59:00.000Z");
  const writer = createCanaryLogWriter({
    directory: DIRECTORY,
    fileSystem,
    clock,
  });

  await writer.write(recordAt("2026-12-06T23:59Z"));
  set("2026-12-07T00:00:00.000Z");
  await writer.write(recordAt("2026-12-07T00:00Z"));

  expect(files.get("2026-12-06")?.mode).toBe(READ_ONLY);
  expect(files.get("2026-12-07")?.mode).toBe(WRITABLE);
});

test("a new writer with no memory closes the earlier day files at the first record of a new day", async () => {
  const { fileSystem, files } = fakeFileSystem();
  const earlier = writerAt(fileSystem, "2026-12-06T23:59:00.000Z");
  await earlier.write(recordAt("2026-12-06T23:59Z"));

  const restarted = writerAt(fileSystem, "2026-12-07T00:00:00.000Z");
  await restarted.write(recordAt("2026-12-07T00:00Z"));

  expect(files.get("2026-12-06")?.mode).toBe(READ_ONLY);
});

test("a record for a closed day is rejected, naming the day, and the file stays the same", async () => {
  const { fileSystem, files, calls } = fakeFileSystem();
  const { clock, set } = movingClock("2026-12-06T23:59:00.000Z");
  const writer = createCanaryLogWriter({
    directory: DIRECTORY,
    fileSystem,
    clock,
  });
  await writer.write(recordAt("2026-12-06T23:59Z"));
  set("2026-12-07T00:00:00.000Z");
  await writer.write(recordAt("2026-12-07T00:00Z"));
  const appendsBefore = calls.filter(
    (call) => call.method === "appendLine",
  ).length;

  await expect(writer.write(recordAt("2026-12-06T23:59Z"))).rejects.toThrow(
    "its file /var/canary/2026-12-06 is read-only",
  );

  expect(files.get("2026-12-06")?.lines).toEqual(["record 2026-12-06T23:59Z"]);
  expect(files.get("2026-12-06")?.mode).toBe(READ_ONLY);
  const appendsAfter = calls.filter(
    (call) => call.method === "appendLine",
  ).length;
  expect(appendsAfter).toBe(appendsBefore);
});

test("a day with a newer day file on disk counts as closed, and the error names that newer file", async () => {
  const { fileSystem, files } = fakeFileSystem({
    "2026-12-06": { mode: WRITABLE, lines: ["record 2026-12-06T10:15Z"] },
    "2026-12-07": { mode: WRITABLE, lines: ["record 2026-12-07T00:00Z"] },
  });
  const writer = writerAt(fileSystem, "2026-12-06T10:20:00.000Z");

  await expect(writer.write(recordAt("2026-12-06T10:20Z"))).rejects.toThrow(
    "the newer day file /var/canary/2026-12-07 exists",
  );

  expect(files.get("2026-12-06")?.lines).toEqual(["record 2026-12-06T10:15Z"]);
});

test("a day whose file is already read-only counts as closed, so its record is rejected", async () => {
  const { fileSystem, files } = fakeFileSystem({
    "2026-12-06": { mode: READ_ONLY, lines: ["record 2026-12-06T10:15Z"] },
  });
  const writer = writerAt(fileSystem, "2026-12-06T10:20:00.000Z");

  await expect(writer.write(recordAt("2026-12-06T10:20Z"))).rejects.toThrow(
    /2026-12-06/,
  );

  expect(files.get("2026-12-06")).toEqual({
    mode: READ_ONLY,
    lines: ["record 2026-12-06T10:15Z"],
  });
});

test("the writer never opens a file in write mode and never truncates one", async () => {
  const { fileSystem, files, calls } = fakeFileSystem();
  const { clock, set } = movingClock("2026-12-06T23:59:00.000Z");
  const writer = createCanaryLogWriter({
    directory: DIRECTORY,
    fileSystem,
    clock,
  });
  await writer.write(recordAt("2026-12-06T23:58Z"));
  await writer.write(recordAt("2026-12-06T23:59Z"));
  set("2026-12-07T00:00:00.000Z");
  await writer.write(recordAt("2026-12-07T00:00Z"));
  await writer.write(recordAt("2026-12-06T23:59Z")).catch(() => undefined);

  for (const call of calls) {
    expect(["appendLine", "list", "setMode"]).toContain(call.method);
  }
  for (const call of calls.filter((item) => item.method === "setMode")) {
    expect(call.args[2]).toBe(READ_ONLY);
  }
  for (const call of calls.filter((item) => item.method === "appendLine")) {
    expect(call.args).toHaveLength(3);
  }
  expect(files.get("2026-12-06")?.lines).toEqual([
    "record 2026-12-06T23:58Z",
    "record 2026-12-06T23:59Z",
  ]);
  expect(files.get("2026-12-07")?.lines).toEqual(["record 2026-12-07T00:00Z"]);
  expect(files.get("2026-12-06")?.mode).toBe(READ_ONLY);
});

test("a restart in the middle of a day keeps the earlier lines", async () => {
  const { fileSystem, files } = fakeFileSystem();
  const before = writerAt(fileSystem, "2026-12-06T10:16:00.000Z");
  await before.write(recordAt("2026-12-06T10:15Z"));
  await before.write(recordAt("2026-12-06T10:16Z"));

  const after = writerAt(fileSystem, "2026-12-06T10:17:00.000Z");
  await after.write(recordAt("2026-12-06T10:17Z"));

  expect(files.get("2026-12-06")?.lines).toEqual([
    "record 2026-12-06T10:15Z",
    "record 2026-12-06T10:16Z",
    "record 2026-12-06T10:17Z",
  ]);
  expect(files.get("2026-12-06")?.mode).toBe(WRITABLE);
});

test("a record for a day after today is refused, naming the day, with no file change", async () => {
  const { fileSystem, files, calls } = fakeFileSystem();
  const writer = writerAt(fileSystem, "2026-12-06T10:00:00.000Z");

  await expect(writer.write(recordAt("2026-12-07T00:00Z"))).rejects.toThrow(
    /2026-12-07/,
  );

  expect(files.size).toBe(0);
  expect(calls.map((call) => call.method)).not.toContain("appendLine");
});

test("a rollover leaves files that are not day files untouched", async () => {
  const { fileSystem, files } = fakeFileSystem({
    "notes.txt": { mode: WRITABLE, lines: ["keep"] },
  });
  const writer = writerAt(fileSystem, "2026-12-06T10:00:00.000Z");

  await writer.write(recordAt("2026-12-06T10:00Z"));

  expect(files.get("notes.txt")).toEqual({
    mode: WRITABLE,
    lines: ["keep"],
  });
});
