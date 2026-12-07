import { beforeEach, expect, test, vi } from "vitest";
import { appendFile, chmod, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Stats } from "node:fs";
import {
  createCanaryLogWriter,
  type CanaryLogFileSystem,
} from "./canary-log.js";
import { runCanaryProbe } from "./canary-probe.js";
import type { CanaryRecord } from "./canary-record.js";
import {
  nodeCanaryLogFileSystem,
  runCanaryProber,
} from "./canary-prober-main.js";

vi.mock("./canary-probe.js");
vi.mock("./canary-log.js");
vi.mock("node:fs/promises");
vi.mock("node:path");

const BASE_URL = "http://service-page.kore.internal";
const DIRECTORY = "/var/lib/canary/logs";
const JOINED_PATH = "/mocked/joined/path";
const NOW = new Date("2026-12-07T10:15:30.000Z");
const ENV = { CANARY_BASE_URL: BASE_URL, CANARY_LOG_DIR: DIRECTORY };

const FAILED_RECORD: CanaryRecord = {
  minute: "2026-12-07T10:15Z",
  results: {
    page: { ok: false, status: null, error: "HTTP 500" },
    tileWrite: null,
    tileRead: null,
    stream: null,
  },
  sequences: [],
  gap: false,
  digest: null,
  pod: null,
};

let written: CanaryRecord[];
let output: Pick<Console, "error">;
let fileSystem: CanaryLogFileSystem;

beforeEach(() => {
  written = [];
  output = { error: vi.fn() };
  fileSystem = { appendLine: vi.fn(), list: vi.fn(), setMode: vi.fn() };
  vi.mocked(join).mockReturnValue(JOINED_PATH);
  vi.mocked(runCanaryProbe).mockResolvedValue(FAILED_RECORD);
  vi.mocked(createCanaryLogWriter).mockReturnValue({
    write: vi.fn(async (record: CanaryRecord) => {
      written.push(record);
    }),
  });
});

function run(env: NodeJS.ProcessEnv = ENV): Promise<number> {
  return runCanaryProber(
    {
      env,
      fetch: vi.fn(),
      clock: { now: () => NOW },
      fileSystem,
    },
    output,
  );
}

test("a missing CANARY_BASE_URL exits 1 and names the variable, with no probe and no write", async () => {
  const { CANARY_BASE_URL: _unused, ...withoutBaseUrl } = ENV;
  await expect(run(withoutBaseUrl)).resolves.toBe(1);
  expect(output.error).toHaveBeenCalledWith(
    expect.stringContaining("CANARY_BASE_URL"),
  );
  expect(runCanaryProbe).not.toHaveBeenCalled();
  expect(written).toEqual([]);
});

test("a missing CANARY_LOG_DIR exits 1 and names the variable, with no probe and no write", async () => {
  const { CANARY_LOG_DIR: _unused, ...withoutDirectory } = ENV;
  await expect(run(withoutDirectory)).resolves.toBe(1);
  expect(output.error).toHaveBeenCalledWith(
    expect.stringContaining("CANARY_LOG_DIR"),
  );
  expect(runCanaryProbe).not.toHaveBeenCalled();
  expect(written).toEqual([]);
});

test("a failed probe still writes its one record and exits 0", async () => {
  await expect(run()).resolves.toBe(0);
  expect(written).toEqual([FAILED_RECORD]);
  expect(output.error).not.toHaveBeenCalled();
});

test("the probe reads the base URL and the writer reads the log directory from the environment", async () => {
  await run();
  expect(runCanaryProbe).toHaveBeenCalledWith(
    expect.objectContaining({ baseUrl: BASE_URL }),
  );
  expect(createCanaryLogWriter).toHaveBeenCalledWith(
    expect.objectContaining({ directory: DIRECTORY, fileSystem }),
  );
});

test("a file system write error exits 1, names the log directory path and says how to fix it", async () => {
  vi.mocked(createCanaryLogWriter).mockReturnValue({
    write: vi.fn(async () => {
      throw Object.assign(new Error("EACCES: permission denied"), {
        code: "EACCES",
      });
    }),
  });
  await expect(run()).resolves.toBe(1);
  expect(output.error).toHaveBeenCalledWith(expect.stringContaining(DIRECTORY));
  expect(output.error).toHaveBeenCalledWith(
    expect.stringContaining("Check that a volume is mounted at CANARY_LOG_DIR"),
  );
});

test("a refusal from the log writer exits 1 with its own message and no volume remedy", async () => {
  const refusal =
    "canary log: day 2026-12-06 is closed because the newer day file /var/lib/canary/logs/2026-12-07 exists.";
  vi.mocked(createCanaryLogWriter).mockReturnValue({
    write: vi.fn(async () => {
      throw new Error(refusal);
    }),
  });
  await expect(run()).resolves.toBe(1);
  expect(output.error).toHaveBeenCalledWith(`error: ${refusal}`);
  expect(output.error).not.toHaveBeenCalledWith(
    expect.stringContaining("Check that a volume is mounted"),
  );
});

test("the node file system appends each record as one line to the day file", async () => {
  await nodeCanaryLogFileSystem.appendLine(DIRECTORY, "2026-12-07", "{}");
  expect(join).toHaveBeenCalledWith(DIRECTORY, "2026-12-07");
  expect(appendFile).toHaveBeenCalledWith(JOINED_PATH, "{}\n");
});

test("the node file system lists each entry of the directory with its mode", async () => {
  vi.mocked(readdir).mockResolvedValue(["2026-12-06" as never]);
  vi.mocked(stat).mockResolvedValue({ mode: 0o100444 } as Stats);
  await expect(nodeCanaryLogFileSystem.list(DIRECTORY)).resolves.toEqual([
    { name: "2026-12-06", mode: 0o100444 },
  ]);
  expect(readdir).toHaveBeenCalledWith(DIRECTORY);
  expect(join).toHaveBeenCalledWith(DIRECTORY, "2026-12-06");
  expect(stat).toHaveBeenCalledWith(JOINED_PATH);
});

test("the node file system changes a closed day file to the given mode", async () => {
  await nodeCanaryLogFileSystem.setMode(DIRECTORY, "2026-12-06", 0o444);
  expect(join).toHaveBeenCalledWith(DIRECTORY, "2026-12-06");
  expect(chmod).toHaveBeenCalledWith(JOINED_PATH, 0o444);
});
