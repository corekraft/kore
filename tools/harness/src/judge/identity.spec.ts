import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readIdentity } from "./identity.js";
import { file } from "./tooling.fixtures.js";

const RANGE = { baseSha: "b", headSha: "h" };
const FILES = [file("a.ts"), file("b.ts")];
const BOTH_IDENTICAL =
  '{"files":[{"path":"a.ts","result":"identical"},{"path":"b.ts","result":"identical"}]}';

const run = vi.fn<Runner["run"]>();

beforeEach(() => {
  run.mockReset();
});

async function read(
  stdout: string,
  files = FILES,
  pattern: "no-behaviour-change" | "feature-flagged" = "no-behaviour-change",
) {
  run.mockResolvedValue({ stdout, stderr: "", code: 1 });
  const notes: string[] = [];
  const proven = await readIdentity(
    { runner: { run }, root: "/repo", pattern },
    RANGE,
    files,
    (note) => notes.push(note),
  );
  return { proven: [...proven], notes };
}

describe("readIdentity", () => {
  it("runs the identity check between the two commits in the repository root", async () => {
    await read(BOTH_IDENTICAL);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "mise",
      ["run", "identity-check", "--", "--json", "b", "h", "a.ts", "b.ts"],
      { cwd: "/repo" },
    );
  });

  it("proves only the paths the check found identical, not different or unsupported", async () => {
    const out =
      '{"files":[{"path":"a.ts","result":"identical"},{"path":"b.ts","result":"different"}]}';
    expect((await read(out)).proven).toEqual(["a.ts"]);
  });

  it("proves nothing and says how to fix it when the check printed no JSON", async () => {
    const { proven, notes } = await read("oops");
    expect(proven).toEqual([]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(
      /identity check unavailable: mise run identity-check did not print the JSON.*fix/s,
    );
  });

  it("proves nothing and reports it when the JSON holds no files list", async () => {
    const { proven, notes } = await read('{"checked":2}');
    expect(proven).toEqual([]);
    expect(notes).toHaveLength(1);
  });

  it("never proves, nor asks the check about, a deleted or renamed path", async () => {
    const files = [
      { ...file("gone.ts"), deleted: true },
      file("new.ts", [], "old.ts"),
    ];
    expect((await read(BOTH_IDENTICAL, files)).proven).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });

  it("does not run the check for another pattern", async () => {
    expect(
      (await read(BOTH_IDENTICAL, FILES, "feature-flagged")).proven,
    ).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });
});
