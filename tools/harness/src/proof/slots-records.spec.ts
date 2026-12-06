import { describe, expect, it } from "vitest";
import { ProofError } from "./error.js";
import { readRehearsals, summaryOf } from "./slots-records.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
const DIRECTORY = "/repo/.kore/rehearsal";

function record(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    flag: "ingress-agentgateway",
    head: HEAD,
    tests: [{ command: "npx vitest run src/proof", code: 0, output: "ok\n" }],
    offRenderIdentical: true,
    mainRendersIdentical: true,
    offRenderScope: "charts",
    offRenderNote: "charts only",
    onRenderOk: true,
    recordedAt: "2026-11-29T10:00:00.000Z",
    ...overrides,
  });
}

function fakeFs(files: Record<string, string>) {
  return {
    readdir: async (dir: string) => {
      if (dir !== DIRECTORY) {
        const error = Object.assign(new Error("missing"), { code: "ENOENT" });
        throw error;
      }
      return Object.keys(files).map((path) => path.slice(DIRECTORY.length + 1));
    },
    readFile: async (path: string) => {
      const text = files[path];
      if (text === undefined) {
        throw new Error(`no file ${path}`);
      }
      return text;
    },
  };
}

describe("summaryOf: whether a rehearsal record passed", () => {
  it("passes when every test exited 0, the flag-off render matched main and the flag-on render completed", () => {
    expect(summaryOf(JSON.parse(record()), "a.json")).toEqual({
      flag: "ingress-agentgateway",
      head: HEAD,
      passed: true,
    });
  });

  it("fails when a test exited non-zero", () => {
    const parsed = JSON.parse(
      record({ tests: [{ command: "npm test", code: 1, output: "" }] }),
    );
    expect(summaryOf(parsed, "a.json").passed).toBe(false);
  });

  it("fails when the flag-off render differed from main", () => {
    expect(
      summaryOf(JSON.parse(record({ offRenderIdentical: false })), "a.json")
        .passed,
    ).toBe(false);
  });

  it("fails when the two renders of main differed, even though the flag-off render matched the first", () => {
    expect(
      summaryOf(JSON.parse(record({ mainRendersIdentical: false })), "a.json")
        .passed,
    ).toBe(false);
  });

  it("fails a record that predates the main-renders field, so it cannot pass unverified", () => {
    const older = JSON.parse(record());
    delete older.mainRendersIdentical;
    expect(summaryOf(older, "a.json").passed).toBe(false);
  });

  it("fails when the flag-on render did not complete", () => {
    expect(
      summaryOf(JSON.parse(record({ onRenderOk: false })), "a.json").passed,
    ).toBe(false);
  });

  it("fails a record with no test, since nothing was proven", () => {
    expect(summaryOf(JSON.parse(record({ tests: [] })), "a.json").passed).toBe(
      false,
    );
  });

  it("refuses a record with no head, naming the file to fix", () => {
    expect(() =>
      summaryOf(JSON.parse(record({ head: undefined })), "a.json"),
    ).toThrow(ProofError);
    expect(() =>
      summaryOf(JSON.parse(record({ head: undefined })), "a.json"),
    ).toThrow(/a\.json/);
  });
});

describe("readRehearsals: the records under .kore/rehearsal", () => {
  it("returns one summary per record file, and names no checkout or render directory", async () => {
    const fs = fakeFs({
      [`${DIRECTORY}/ingress-agentgateway-0123456789ab.json`]: record(),
      [`${DIRECTORY}/ingress-agentgateway-head-0123456789ab`]: "",
    });
    await expect(readRehearsals(fs, ROOT)).resolves.toEqual([
      { flag: "ingress-agentgateway", head: HEAD, passed: true },
    ]);
  });

  it("returns none when no rehearsal has run yet", async () => {
    await expect(readRehearsals(fakeFs({}), ROOT)).resolves.toEqual([]);
  });

  it("refuses a record that is not JSON, naming the file and the fix", async () => {
    const path = `${DIRECTORY}/flag-0123456789ab.json`;
    await expect(
      readRehearsals(fakeFs({ [path]: "{not json" }), ROOT),
    ).rejects.toThrow(/flag-0123456789ab\.json.*Delete it/);
  });
});
