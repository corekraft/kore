import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import {
  NONE_REPLAY_RECORD,
  noneReplayGate,
  type NoneReplayRecord,
  type ReplayLabel,
  writeNoneReplay,
} from "./none-replay.js";
import { noneRuleOf } from "./none-rule.js";

const fixes = (...prs: number[]): Record<number, ReplayLabel> =>
  Object.fromEntries(prs.map((pr) => [pr, "fix"])) as Record<
    number,
    ReplayLabel
  >;

function memoryFileSystem(files: Map<string, string>): FileSystem {
  return {
    readFile: async (path: string) => {
      const text = files.get(path);
      if (text === undefined) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      }
      return text;
    },
    readdir: async (dir: string) =>
      [...files.keys()]
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => path.slice(dir.length + 1))
        .filter((name) => !name.includes("/")),
    writeFile: async (path: string, content: string) => {
      files.set(path, content);
    },
  } as unknown as FileSystem;
}

const ROOT = "/checkout";
const RULE_DIR = "tools/harness/src/judge";
const RULE_NAMES = [
  "charter-paths.ts",
  "hints.ts",
  "none-replay.ts",
  "verdict.ts",
];

function withRule(files: Map<string, string>): Map<string, string> {
  for (const name of RULE_NAMES) {
    files.set(`${ROOT}/${RULE_DIR}/${name}`, `source ${name}`);
  }
  return files;
}

const ruleOf = (fs: FileSystem) => noneRuleOf(fs, ROOT);
const RECORD = `${ROOT}/${NONE_REPLAY_RECORD}`;

const recordWith = (fields: Partial<NoneReplayRecord>): NoneReplayRecord => ({
  generatedAt: "2026-12-07T00:00:00.000Z",
  scanned: 300,
  matches: [1, 2, 3],
  labels: fixes(1, 2, 3),
  reverted: [],
  result: "pass",
  reasons: [],
  rule: "current-rule",
  ...fields,
});

describe("noneReplayGate refuses a replay that is missing, failed or unreadable", () => {
  it("refuses when no replay is recorded, and names the command that runs it", async () => {
    const reason = await noneReplayGate(memoryFileSystem(new Map()), ROOT);
    expect(reason).toContain("harness judge replay-none");
  });

  it("refuses a recorded fail, and carries its reasons", async () => {
    const fs = memoryFileSystem(withRule(new Map()));
    await writeNoneReplay(
      fs,
      ROOT,
      recordWith({
        result: "fail",
        labels: { ...fixes(1, 3), 2: "new-behaviour" },
        reasons: ["pull request 2 adds new behaviour"],
        rule: await ruleOf(fs),
      }),
    );
    expect(await noneReplayGate(fs, ROOT)).toContain(
      "pull request 2 adds new behaviour",
    );
  });

  it("refuses a recorded widen, since the range has not reached a pass", async () => {
    const fs = memoryFileSystem(withRule(new Map()));
    await writeNoneReplay(
      fs,
      ROOT,
      recordWith({
        result: "widen",
        matches: [1],
        labels: fixes(1),
        reasons: ["only 1 match"],
        rule: await ruleOf(fs),
      }),
    );
    expect(await noneReplayGate(fs, ROOT)).toContain("only 1 match");
  });

  it("refuses a record it cannot read, and says so", async () => {
    const files = withRule(new Map([[RECORD, "{not json"]]));
    expect(await noneReplayGate(memoryFileSystem(files), ROOT)).toContain(
      "cannot be read",
    );
  });
});

describe("noneReplayGate refuses a pass that the current rule does not vouch for", () => {
  it("refuses a record with no rule identity, since it cannot be tied to a rule", async () => {
    const fs = memoryFileSystem(withRule(new Map()));
    const unpinned: Partial<NoneReplayRecord> = recordWith({});
    delete unpinned.rule;
    await writeNoneReplay(fs, ROOT, unpinned as NoneReplayRecord);
    expect(await noneReplayGate(fs, ROOT)).toContain("cannot be read");
  });

  it("refuses a pass recorded under an earlier version of the none rule", async () => {
    const fs = memoryFileSystem(withRule(new Map()));
    await writeNoneReplay(fs, ROOT, recordWith({ rule: "an-older-rule" }));
    expect(await noneReplayGate(fs, ROOT)).toContain(
      "changed after the recorded replay",
    );
  });

  it("passes a recorded pass made under the current rule, so the activation may turn the flag on", async () => {
    const fs = memoryFileSystem(withRule(new Map()));
    await writeNoneReplay(fs, ROOT, recordWith({ rule: await ruleOf(fs) }));
    expect(await noneReplayGate(fs, ROOT)).toBeUndefined();
  });

  it("refuses a pass once a rule source changes after the replay", async () => {
    const files = withRule(new Map());
    const fs = memoryFileSystem(files);
    await writeNoneReplay(fs, ROOT, recordWith({ rule: await ruleOf(fs) }));
    files.set(`${ROOT}/${RULE_DIR}/hints.ts`, "edited");
    expect(await noneReplayGate(fs, ROOT)).toContain(
      "changed after the recorded replay",
    );
  });
});

describe("noneReplayGate reads a missing record as missing, and rethrows any other read failure", () => {
  it("rethrows a read failure that is not a missing file", async () => {
    const fs = {
      readFile: async () => {
        throw Object.assign(new Error("EACCES: permission denied"), {
          code: "EACCES",
        });
      },
    } as unknown as FileSystem;
    await expect(noneReplayGate(fs, ROOT)).rejects.toThrow("EACCES");
  });
});
