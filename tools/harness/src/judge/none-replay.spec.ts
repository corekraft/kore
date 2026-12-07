import { describe, expect, it, vi } from "vitest";
import type { CommandContext, FileSystem } from "../runtime/index.js";
import {
  listMerged,
  NONE_REPLAY_RECORD,
  noneReplayGate,
  type ReplayLabel,
  parseLabels,
  replayRecord,
  replayVerdict,
  revertedNumbers,
  writeNoneReplay,
} from "./none-replay.js";

const fixes = (...prs: number[]): Record<number, ReplayLabel> =>
  Object.fromEntries(prs.map((pr) => [pr, "fix"])) as Record<
    number,
    ReplayLabel
  >;

const window = { scanned: 300, reverted: [] as number[] };

describe("replayVerdict passes the rule only on a full, labelled and unreverted window", () => {
  it("passes at 300 merged pull requests with three fix matches and no revert", () => {
    expect(
      replayVerdict({ ...window, matches: [1, 2, 3], labels: fixes(1, 2, 3) }),
    ).toEqual({ result: "pass", reasons: [] });
  });

  it("widens the range when fewer than three pull requests match", () => {
    expect(
      replayVerdict({ ...window, matches: [1, 2], labels: fixes(1, 2) }),
    ).toMatchObject({
      result: "widen",
      reasons: [expect.stringContaining("only 2 match")],
    });
  });

  it("widens the range when fewer than 300 merged pull requests were read", () => {
    expect(
      replayVerdict({
        scanned: 120,
        reverted: [],
        matches: [1, 2, 3],
        labels: fixes(1, 2, 3),
      }),
    ).toMatchObject({
      result: "widen",
      reasons: [expect.stringContaining("120 merged pull requests")],
    });
  });
});

describe("replayVerdict fails a replay that a challenger or a revert undoes", () => {
  it("fails when a match is labelled new behaviour, and names it", () => {
    expect(
      replayVerdict({
        ...window,
        matches: [1, 2, 3],
        labels: { ...fixes(1, 3), 2: "new-behaviour" },
      }),
    ).toMatchObject({
      result: "fail",
      reasons: [expect.stringContaining("pull request 2 adds new behaviour")],
    });
  });

  it("fails when a match has no label, so no challenger has read it", () => {
    expect(
      replayVerdict({ ...window, matches: [1, 2, 3], labels: fixes(1, 2) }),
    ).toMatchObject({
      result: "fail",
      reasons: [
        expect.stringContaining("pull request 3 has no challenger label"),
      ],
    });
  });

  it("fails when a revert undoes a match, and names it", () => {
    expect(
      replayVerdict({
        ...window,
        reverted: [2],
        matches: [1, 2, 3],
        labels: fixes(1, 2, 3),
      }),
    ).toMatchObject({
      result: "fail",
      reasons: [
        expect.stringContaining("pull request 2 was undone by a revert"),
      ],
    });
  });

  it("ignores a label on a pull request that does not match", () => {
    expect(
      replayVerdict({
        ...window,
        matches: [1, 2, 3],
        labels: { ...fixes(1, 2, 3), 9: "new-behaviour" },
      }).result,
    ).toBe("pass");
  });
});

function memoryFileSystem(files: Map<string, string>): FileSystem {
  return {
    readFile: async (path: string) => {
      const text = files.get(path);
      if (text === undefined) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      }
      return text;
    },
    writeFile: async (path: string, content: string) => {
      files.set(path, content);
    },
  } as unknown as FileSystem;
}

const ROOT = "/checkout";
const RECORD = `${ROOT}/${NONE_REPLAY_RECORD}`;

describe("noneReplayGate refuses the flag until a pass is recorded", () => {
  it("refuses when no replay is recorded, and names the command that runs it", async () => {
    const reason = await noneReplayGate(memoryFileSystem(new Map()), ROOT);
    expect(reason).toContain("harness judge replay-none");
  });

  it("refuses a recorded fail, and carries its reasons", async () => {
    const files = new Map<string, string>();
    const fs = memoryFileSystem(files);
    await writeNoneReplay(fs, ROOT, {
      generatedAt: "2026-12-07T00:00:00.000Z",
      scanned: 300,
      matches: [1, 2, 3],
      labels: { ...fixes(1, 3), 2: "new-behaviour" },
      reverted: [],
      result: "fail",
      reasons: ["pull request 2 adds new behaviour"],
    });
    expect(await noneReplayGate(fs, ROOT)).toContain(
      "pull request 2 adds new behaviour",
    );
  });

  it("refuses a recorded widen, since the range has not reached a pass", async () => {
    const fs = memoryFileSystem(new Map());
    await writeNoneReplay(fs, ROOT, {
      generatedAt: "2026-12-07T00:00:00.000Z",
      scanned: 300,
      matches: [1],
      labels: fixes(1),
      reverted: [],
      result: "widen",
      reasons: ["only 1 match"],
    });
    expect(await noneReplayGate(fs, ROOT)).toContain("only 1 match");
  });

  it("refuses a record it cannot read, and says so", async () => {
    const files = new Map([[RECORD, "{not json"]]);
    expect(await noneReplayGate(memoryFileSystem(files), ROOT)).toContain(
      "cannot be read",
    );
  });

  it("passes a recorded pass, so the activation may turn the flag on", async () => {
    const fs = memoryFileSystem(new Map());
    await writeNoneReplay(fs, ROOT, {
      generatedAt: "2026-12-07T00:00:00.000Z",
      scanned: 300,
      matches: [1, 2, 3],
      labels: fixes(1, 2, 3),
      reverted: [],
      result: "pass",
      reasons: [],
    });
    expect(await noneReplayGate(fs, ROOT)).toBeUndefined();
  });
});

describe("revertedNumbers finds each merged pull request that a later revert undoes", () => {
  it("names the pull request whose title a revert quotes, and no other", () => {
    expect(
      revertedNumbers([
        { number: 10, title: "fix(harness): stop the gate (#10)" },
        { number: 11, title: 'Revert "fix(harness): stop the gate (#10)"' },
        { number: 12, title: "fix(judge): read the flag (#12)" },
      ]),
    ).toEqual([10]);
  });
});

describe("revertedNumbers also reads a Conventional Commits revert", () => {
  it("names the pull request that a revert: title undoes", () => {
    expect(
      revertedNumbers([
        { number: 10, title: "fix(harness): stop the gate (#10)" },
        { number: 11, title: "revert: fix(harness): stop the gate (#10)" },
      ]),
    ).toEqual([10]);
  });
});

describe("listMerged lists the merged pull requests, and names a failed read", () => {
  it("reads the number and title of each merged pull request, newest first, up to the limit", async () => {
    const runner = {
      run: vi.fn(async () => ({
        code: 0,
        stdout: '[{"number": 4, "title": "fix(a): four"}]',
        stderr: "",
      })),
    };
    const context = { deps: { runner } } as unknown as CommandContext;
    expect(await listMerged(context, "/repo", "corekraft/kore", 300)).toEqual([
      { number: 4, title: "fix(a): four" },
    ]);
    expect(runner.run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["--state", "merged", "--limit", "300"]),
      { cwd: "/repo" },
    );
  });

  it("names the repository and the command to rerun when gh cannot list them", async () => {
    const runner = {
      run: vi.fn(async () => ({ code: 1, stdout: "", stderr: "HTTP 401" })),
    };
    const context = { deps: { runner } } as unknown as CommandContext;
    await expect(
      listMerged(context, "/repo", "corekraft/kore", 300),
    ).rejects.toThrow(
      "could not list the merged pull requests of corekraft/kore: HTTP 401",
    );
  });
});

describe("parseLabels refuses a labels file that is not JSON, and says what it takes", () => {
  it("names the shape the file must have", () => {
    expect(() => parseLabels("{nope")).toThrow("The labels file is not JSON");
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

describe("parseLabels reads the challenger's labels and refuses any other value", () => {
  it("reads each pull request number to its label", () => {
    expect(parseLabels('{"12": "fix", "15": "new-behaviour"}')).toEqual({
      12: "fix",
      15: "new-behaviour",
    });
  });

  it("refuses a label that is neither fix nor new-behaviour, naming the pull request", () => {
    expect(() => parseLabels('{"12": "maybe"}')).toThrow(
      'pull request 12 has the label "maybe"',
    );
  });

  it("refuses a file that is not a JSON object", () => {
    expect(() => parseLabels("[1, 2]")).toThrow(
      "labels file must be a JSON object",
    );
  });
});

describe("replayRecord runs the rule over the window and records the verdict", () => {
  const merged = Array.from({ length: 300 }, (_, i) => ({
    number: 300 - i,
    title: `chore: change ${300 - i}`,
  }));

  it("records a pass when three labelled matches stand and none is reverted", async () => {
    const record = await replayRecord({
      merged,
      matchOf: async (pr) => [5, 6, 7].includes(pr),
      labels: { 5: "fix", 6: "fix", 7: "fix" },
      generatedAt: "2026-12-07T00:00:00.000Z",
    });
    expect(record).toMatchObject({
      scanned: 300,
      matches: [7, 6, 5],
      result: "pass",
      reasons: [],
    });
  });

  it("asks the rule about every merged pull request in the window, once each", async () => {
    const seen: number[] = [];
    await replayRecord({
      merged,
      matchOf: async (pr) => {
        seen.push(pr);
        return false;
      },
      labels: {},
      generatedAt: "2026-12-07T00:00:00.000Z",
    });
    expect(seen).toHaveLength(300);
    expect(new Set(seen).size).toBe(300);
  });
});
