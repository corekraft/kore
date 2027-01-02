import { describe, expect, it } from "vitest";
import { recordResult } from "./record.js";

const COMMIT = "1fea88fb7a89b4de1efebd137bb9787b919cda24";
const COMMANDS = [
  "mise run test-related tools/harness/src/attached-results/record.spec.ts",
];
const COUNTS = { passed: 12, failed: 0, skipped: 1 };

describe("recordResult: a run that ends with code 1 gives a failed result", () => {
  it("gives the result failed for a run that ends with end code 1", () => {
    const record = recordResult({
      commit: COMMIT,
      commands: COMMANDS,
      counts: COUNTS,
      endCode: 1,
    });

    expect(record.result).toBe("failed");
  });

  it("gives the result failed when a test fails, even with end code 0", () => {
    const record = recordResult({
      commit: COMMIT,
      commands: COMMANDS,
      counts: { passed: 11, failed: 1, skipped: 0 },
      endCode: 0,
    });

    expect(record.result).toBe("failed");
  });
});

describe("recordResult: a run with no passed test gives a failed result", () => {
  it("gives the result failed when every test is skipped, even with end code 0", () => {
    const record = recordResult({
      commit: COMMIT,
      commands: COMMANDS,
      counts: { passed: 0, failed: 0, skipped: 4 },
      endCode: 0,
    });

    expect(record.result).toBe("failed");
  });

  it("gives the result failed when no test ran at all, even with end code 0", () => {
    const record = recordResult({
      commit: COMMIT,
      commands: COMMANDS,
      counts: { passed: 0, failed: 0, skipped: 0 },
      endCode: 0,
    });

    expect(record.result).toBe("failed");
  });
});

describe("recordResult: a green run gives a passed result", () => {
  it("keeps the commit, commands, counts and end code of a passed run", () => {
    const record = recordResult({
      commit: COMMIT,
      commands: COMMANDS,
      counts: COUNTS,
      endCode: 0,
    });

    expect(record).toEqual({
      commit: COMMIT,
      commands: COMMANDS,
      counts: COUNTS,
      endCode: 0,
      result: "passed",
    });
  });
});

describe("recordResult: a record names one full commit", () => {
  it("refuses a record with no commit, and names git rev-parse HEAD", () => {
    expect(() =>
      recordResult({
        commit: "",
        commands: COMMANDS,
        counts: COUNTS,
        endCode: 0,
      }),
    ).toThrow(
      "No full commit in the result. Pass the 40-character hash that `git rev-parse HEAD` prints, not a branch name.",
    );
  });

  it("refuses a branch name and a short hash", () => {
    expect(() =>
      recordResult({
        commit: "ticket-10213-writer",
        commands: COMMANDS,
        counts: COUNTS,
        endCode: 0,
      }),
    ).toThrow("No full commit in the result.");

    expect(() =>
      recordResult({
        commit: "1fea88fb7a",
        commands: COMMANDS,
        counts: COUNTS,
        endCode: 0,
      }),
    ).toThrow("No full commit in the result.");
  });
});

describe("recordResult: a record names the commands that ran", () => {
  it("refuses a record with no command, and names the task form", () => {
    expect(() =>
      recordResult({
        commit: COMMIT,
        commands: [],
        counts: COUNTS,
        endCode: 0,
      }),
    ).toThrow(
      "No command in the result. Pass each test command that the run ran, such as `mise run test-related <files>`.",
    );
  });
});
