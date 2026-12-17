import { appendFile, mkdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { drillEvidenceStore } from "./backup-drill-evidence-store.js";
import { recordRestoreDrill } from "./backup-drill-record.js";

vi.mock("node:fs/promises", () => ({
  appendFile: vi.fn(),
  mkdir: vi.fn(),
  readFile: vi.fn(),
}));

const PATH = "/repo/.kore/exports/vps/drill-evidence.jsonl";
const ENVIRONMENT = { name: "vps", features: { "database-backups": true } };
const FIRST_TIME = new Date("2026-12-13T05:00:00.000Z");
const SECOND_TIME = new Date("2026-12-20T05:00:00.000Z");
const PASSED_LINE = `${JSON.stringify({
  source: "weekly-canary",
  time: FIRST_TIME.toISOString(),
  database: "canary",
  result: "passed",
})}\n`;
const FAILED_LINE = `${JSON.stringify({
  source: "weekly-canary",
  time: SECOND_TIME.toISOString(),
  database: "canary",
  result: "failed",
})}\n`;

function recordDrill(
  evidence: ReturnType<typeof drillEvidenceStore>,
  result: "passed" | "failed",
  now: Date,
) {
  return recordRestoreDrill(
    { database: "canary", source: "weekly-canary", result },
    { environment: ENVIRONMENT, now, evidence },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

test("appends each drill as one JSON line to the environment's evidence file, in the order the drills ran", async () => {
  const store = drillEvidenceStore(PATH);

  await recordDrill(store, "passed", FIRST_TIME);
  await recordDrill(store, "failed", SECOND_TIME);

  expect(mkdir).toHaveBeenCalledWith("/repo/.kore/exports/vps", {
    recursive: true,
  });
  expect(appendFile).toHaveBeenNthCalledWith(1, PATH, PASSED_LINE);
  expect(appendFile).toHaveBeenNthCalledWith(2, PATH, FAILED_LINE);
});

test("reads the same records after a restart, in the order they were written", async () => {
  let fileText = "";
  vi.mocked(appendFile).mockImplementation(async (_path, line) => {
    if (typeof line !== "string") {
      throw new Error("the store appends a text line, not binary data");
    }
    fileText += line;
  });
  vi.mocked(readFile).mockImplementation(async () => fileText);

  await recordDrill(drillEvidenceStore(PATH), "passed", FIRST_TIME);
  await recordDrill(drillEvidenceStore(PATH), "failed", SECOND_TIME);

  await expect(drillEvidenceStore(PATH).read()).resolves.toEqual([
    {
      source: "weekly-canary",
      time: FIRST_TIME.toISOString(),
      database: "canary",
      result: "passed",
    },
    {
      source: "weekly-canary",
      time: SECOND_TIME.toISOString(),
      database: "canary",
      result: "failed",
    },
  ]);
});

test("reads no record while the evidence file does not exist yet", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("no such file"), { code: "ENOENT" }),
  );

  await expect(drillEvidenceStore(PATH).read()).resolves.toEqual([]);
});

test("refuses a line that is not a drill record, naming the file and the line", async () => {
  vi.mocked(readFile).mockResolvedValue("not json\n");

  await expect(drillEvidenceStore(PATH).read()).rejects.toThrow(
    `${PATH} line 1 is not a drill record`,
  );
});

test("refuses a line that is valid JSON but names no drill source, time, database or result", async () => {
  vi.mocked(readFile).mockResolvedValue(`${PASSED_LINE}{}\n`);

  await expect(drillEvidenceStore(PATH).read()).rejects.toThrow(
    `${PATH} line 2 is not a drill record`,
  );
});
