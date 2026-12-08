import { describe, expect, it, vi } from "vitest";
import { advisorPortsOf, ledgerPortOf } from "../src/cli/index.js";
import {
  defaultDecisions,
  type DefaultRun,
  type DueDecision,
} from "../src/decision/index.js";
import { Ledger } from "../src/ledger/index.js";
import type {
  CliDeps,
  Clock,
  FileSystem,
  IdSource,
  Runner,
} from "../src/runtime/index.js";

const OCCURRED = "2026-11-30T12:00:00.000Z";
const TARGET = { repo: "corekraft/kore", cwd: "/repo" };
const POSTED_DEFAULT =
  "Defaulted: option approve, the recommendation on silence, after the silence period and a passing re-check against main. The decision is closed.";

function realLedger(): { lines: string[]; ledger: Ledger } {
  const lines: string[] = [];
  const side = new Map<string, string>();
  const enoent = (path: string) =>
    Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
  const fs = {
    appendFile: async (_path: string, text: string) => {
      lines.push(...text.split("\n").filter((line) => line !== ""));
    },
    readLines: async function* () {
      yield* lines;
    },
    createFile: async (path: string, text: string) => {
      if (side.has(path)) {
        throw Object.assign(new Error(`EEXIST: ${path}`), { code: "EEXIST" });
      }
      side.set(path, text);
    },
    remove: async (path: string) => {
      side.delete(path);
    },
    exists: async (path: string) => side.has(path),
    readFile: async (path: string) => {
      const text = side.get(path);
      if (text === undefined) {
        throw enoent(path);
      }
      return text;
    },
    readdir: async () => [],
  } as unknown as FileSystem;
  const clock = {
    now: () => new Date(OCCURRED),
    sleep: async () => undefined,
  } as unknown as Clock;
  const ids = { next: () => "event-1" } as unknown as IdSource;
  return {
    lines,
    ledger: new Ledger(fs, clock, ids, "/repo/.kore/state/ledger.jsonl"),
  };
}

const plainPaused = (posted: string[]): DueDecision => ({
  rule: {
    issue: 7,
    now: OCCURRED,
    postedAt: "2026-11-25T08:00:00Z",
    body: "B7",
    brief: undefined,
    paused: true,
    comments: [],
    matched: undefined,
    reserved: [],
    verdicts: [],
    author: "",
  },
  posted,
  graph: [],
});

describe("the default's ledger port writes decision.defaulted through the ledger's real parser", () => {
  it.each([
    ["a default taken", false],
    ["an audit of a default", true],
  ])(
    "appends an event the ledger accepts, with source claude and the category as its label, for %s",
    async (_label, wouldDefault) => {
      const { lines, ledger } = realLedger();
      const port = ledgerPortOf(ledger, false);

      const written = await port.record({
        number: 7,
        wouldDefault,
        occurredAt: OCCURRED,
        label: "product-scope",
      });

      expect(written).toEqual({ ok: true });
      expect(lines.map((line) => JSON.parse(line))).toEqual([
        expect.objectContaining({
          kind: "decision.defaulted",
          source: "claude",
          number: 7,
          wouldDefault,
          occurredAt: OCCURRED,
          label: "product-scope",
        }),
      ]);
    },
  );

  it("reports a default the ledger has just recorded as recorded, and only for its flag", async () => {
    const { ledger } = realLedger();
    const port = ledgerPortOf(ledger, false);

    await port.record({
      number: 7,
      wouldDefault: false,
      occurredAt: OCCURRED,
      label: "product-scope",
    });

    expect(await port.recorded(7, false)).toBe(true);
    expect(await port.recorded(7, true)).toBe(false);
  });
});

describe("a plain paused decision whose default is already posted is held", () => {
  it.each<[string, DefaultRun]>([
    ["a real run", { defaultOn: true, twoWayOn: true, env: {} }],
    [
      "an audit run",
      {
        defaultOn: false,
        twoWayOn: true,
        off: "decision-default-on-silence",
        env: {},
      },
    ],
  ])(
    "posts nothing, records nothing and closes nothing on it, in %s",
    async (_label, run) => {
      const { ledger } = realLedger();
      const runner = { run: vi.fn() };

      const results = await defaultDecisions(
        {
          runner: runner as unknown as Runner,
          target: TARGET,
          ledger: ledgerPortOf(ledger, false),
        },
        run,
        [plainPaused([POSTED_DEFAULT])],
      );

      expect(results).toEqual([
        { issue: 7, action: "none", reasons: ["the decision is paused"] },
      ]);
      expect(runner.run).not.toHaveBeenCalled();
      expect(
        (await ledger.list({ kind: "decision.defaulted" })).events,
      ).toEqual([]);
    },
  );
});

describe("the schedule's advisor port writes decision.scheduled through the ledger's real parser", () => {
  it("appends one event the ledger accepts for an issue, however often it is asked", async () => {
    const { lines, ledger } = realLedger();
    const deps = { clock: { now: () => new Date(OCCURRED) } } as CliDeps;
    const port = advisorPortsOf(deps, "/repo", TARGET.repo, ledger);

    expect(await port.record(7)).toBeUndefined();
    expect(await port.record(7)).toBeUndefined();

    expect(lines.map((line) => JSON.parse(line))).toEqual([
      expect.objectContaining({
        kind: "decision.scheduled",
        source: "claude",
        number: 7,
      }),
    ]);
  });
});
