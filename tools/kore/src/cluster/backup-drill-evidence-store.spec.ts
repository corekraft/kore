import { appendFile, mkdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { drillEvidenceStore } from "./backup-drill-evidence-store.js";

vi.mock("node:fs/promises", () => ({
  appendFile: vi.fn(),
  mkdir: vi.fn(),
  readFile: vi.fn(),
}));

const PATH = "/repo/.kore/exports/vps/drill-evidence.jsonl";
const PASSED = {
  source: "weekly-canary" as const,
  time: "2026-12-13T05:00:00.000Z",
  database: "canary",
  result: "passed" as const,
};
const FAILED = {
  ...PASSED,
  time: "2026-12-20T05:00:00.000Z",
  result: "failed" as const,
};

beforeEach(() => {
  vi.resetAllMocks();
});

test("appends one drill record as one JSON line to the environment's evidence file", async () => {
  await drillEvidenceStore(PATH).append(PASSED);

  expect(mkdir).toHaveBeenCalledWith("/repo/.kore/exports/vps", {
    recursive: true,
  });
  expect(appendFile).toHaveBeenCalledWith(PATH, `${JSON.stringify(PASSED)}\n`);
});

test("reads no record while the evidence file does not exist yet", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("no such file"), { code: "ENOENT" }),
  );

  await expect(drillEvidenceStore(PATH).read()).resolves.toEqual([]);
});

test("reads the records back in the order they were appended", async () => {
  vi.mocked(readFile).mockResolvedValue(
    `${JSON.stringify(PASSED)}\n${JSON.stringify(FAILED)}\n`,
  );

  await expect(drillEvidenceStore(PATH).read()).resolves.toEqual([
    PASSED,
    FAILED,
  ]);
});

test("refuses a line that is not a drill record, naming the file and the line", async () => {
  vi.mocked(readFile).mockResolvedValue("not json\n");

  await expect(drillEvidenceStore(PATH).read()).rejects.toThrow(
    `${PATH} line 1 is not a drill record`,
  );
});

test("refuses a line that is valid JSON but names no drill source, time, database or result", async () => {
  vi.mocked(readFile).mockResolvedValue(`${JSON.stringify(PASSED)}\n{}\n`);

  await expect(drillEvidenceStore(PATH).read()).rejects.toThrow(
    `${PATH} line 2 is not a drill record`,
  );
});
