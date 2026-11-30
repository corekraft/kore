import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanesError } from "./lanes-error.js";
import { readLanesInput } from "./reader.js";
import { rowsOf } from "./reader-rows.js";
import {
  BD_LIST,
  DB,
  FULL,
  FULL_ROWS,
  answerRowsFrom,
  runnerAnswering,
} from "./reader-support.js";

// The row helpers are stubs: each test sets what they return. Their own spec,
// reader-rows.spec.ts, holds the parsing and its messages.
vi.mock("./reader-rows.js", () => ({
  rowsOf: vi.fn(),
  rowsIn: vi.fn(),
  enumOf: vi.fn(),
  numberOf: vi.fn(),
  labelNames: vi.fn(),
  fieldOf: vi.fn(),
  subIssueTotalOf: vi.fn(),
}));

beforeEach(() => {
  answerRowsFrom({});
});

describe("reading bd from the named database", () => {
  it("names the bd database on every bd call, so bd never picks one from the cwd or the environment", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner, run } = runnerAnswering(FULL);
    await readLanesInput(runner, "/repo", DB);
    const bdCalls = run.mock.calls.filter(([command]) => command === "bd");
    expect(bdCalls.length).toBeGreaterThan(0);
    for (const [, args] of bdCalls) {
      expect(args.slice(0, 2)).toEqual(["--db", DB]);
    }
  });

  it("names the bd database and the fix when the bd read fails, and reads nothing from GitHub", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner, run } = runnerAnswering({
      ...FULL,
      [BD_LIST]: { code: 1, stderr: "database locked" },
    });
    const attempt = readLanesInput(runner, "/repo", DB);
    await expect(attempt).rejects.toBeInstanceOf(LanesError);
    await expect(attempt).rejects.toThrow(
      /bd list failed in bd database \/repo\/\.beads\/embeddeddolt: database locked/,
    );
    expect(run.mock.calls.some(([command]) => command === "gh")).toBe(false);
  });

  it("passes the list helper's error through unchanged, so an unreadable bd list never reads as empty", async () => {
    const stub = new LanesError("stubbed bd list error");
    vi.mocked(rowsOf).mockImplementationOnce(() => {
      throw stub;
    });
    const { runner } = runnerAnswering(FULL);
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toBe(stub);
  });

  it("refuses a bd item with no id, since skipping it would let sync create a duplicate", async () => {
    answerRowsFrom({ ...FULL_ROWS, "bd list": [{ status: "open" }] });
    const { runner } = runnerAnswering(FULL);
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toThrow(
      /bd list returned an item with no id from bd database \/repo\/\.beads\/embeddeddolt.*bd doctor/,
    );
  });

  it("reads a bd-native id as the item's own id, with its blocks edges, and refuses nothing", async () => {
    answerRowsFrom({
      ...FULL_ROWS,
      "bd list": [
        {
          id: "kore-m7eh",
          status: "open",
          priority: 2,
          labels: [],
          dependencies: [
            { issue_id: "kore-m7eh", depends_on_id: "kore-12", type: "blocks" },
          ],
        },
      ],
    });
    const { runner } = runnerAnswering(FULL);
    const input = await readLanesInput(runner, "/repo", DB);
    expect(input.bd).toEqual([
      {
        id: "kore-m7eh",
        status: "open",
        priority: 2,
        labels: [],
        dependsOn: ["kore-12"],
      },
    ]);
  });
});
