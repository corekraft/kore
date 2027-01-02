import { describe, expect, it } from "vitest";
import { type GroupChange, orderSuspects } from "./suspects.js";

const FAILED_FILE = "tools/harness/src/flow/index.spec.ts";
const FAILED = { file: FAILED_FILE };

function orderedShas(group: GroupChange[]): string[] {
  return orderSuspects(group, FAILED).map((change) => change.sha);
}

describe("the suspect order", () => {
  it("puts the change of the failed file first", () => {
    const group: GroupChange[] = [
      { sha: "commit-2", files: [FAILED_FILE] },
      { sha: "commit-1", files: ["tools/harness/src/flow/index.ts"] },
      { sha: "commit-3", files: ["docs/index.md"] },
    ];

    expect(orderedShas(group)[0]).toBe("commit-2");
  });

  it("puts a change in the failed file's folder before other code", () => {
    const group: GroupChange[] = [
      { sha: "same-folder", files: ["tools/harness/src/flow/index.ts"] },
      { sha: "other-code", files: ["tools/harness/src/ledger/index.ts"] },
    ];

    expect(orderedShas(group)).toEqual(["same-folder", "other-code"]);
  });

  it("puts a change of documents only last, after other code", () => {
    const group: GroupChange[] = [
      { sha: "other-code", files: ["tools/harness/src/ledger/index.ts"] },
      { sha: "documents", files: ["docs/index.md", "docs/flow.md"] },
    ];

    expect(orderedShas(group)).toEqual(["other-code", "documents"]);
  });

  it("puts a change with no files last, as a change of documents only", () => {
    const group: GroupChange[] = [
      { sha: "other-code", files: ["tools/harness/src/ledger/index.ts"] },
      { sha: "no-files", files: [] },
    ];

    expect(orderedShas(group)).toEqual(["other-code", "no-files"]);
  });

  it("keeps the newest of equal changes first", () => {
    const group: GroupChange[] = [
      { sha: "oldest", files: ["tools/harness/src/ledger/index.ts"] },
      { sha: "middle", files: ["tools/harness/src/ledger/index.ts"] },
      { sha: "newest", files: ["tools/harness/src/ledger/index.ts"] },
    ];

    expect(orderedShas(group)).toEqual(["newest", "middle", "oldest"]);
  });

  it("returns each change of the group once", () => {
    const group: GroupChange[] = [
      { sha: "commit-1", files: [FAILED_FILE, "docs/index.md"] },
      { sha: "commit-2", files: ["tools/harness/src/ledger/index.ts"] },
      { sha: "commit-3", files: ["docs/flow.md"] },
    ];

    expect(orderedShas(group).sort()).toEqual([
      "commit-1",
      "commit-2",
      "commit-3",
    ]);
  });

  it("refuses a failed test that names no file, and says what to pass", () => {
    expect(() => orderSuspects([], { file: "  " })).toThrow(
      "The failed test names no file. Pass the path of the spec that failed",
    );
  });
});
