import { describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { ledgerCommands } from "./ledger-commands.js";
import { FakeRunner, MemoryFileSystem } from "../testing/index.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const REPO = "corekraft/kore";
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const CURSOR = `${LEDGER}.cursor`;
const CONFIG = "/repo/.claude/harness.json";
const OVERLAY = "/repo/infra/environments/local/environment.yaml";
const SEEDED_CURSOR = {
  signals: "2026-01-02T00:00:00Z",
  actions: "2026-01-02T00:00:00Z",
  overturns: 3,
};
const ISSUE = {
  number: 7,
  title: "secret title",
  body: "secret body",
  createdAt: "2026-01-05T00:00:00Z",
  closedAt: "2026-01-09T00:00:00Z",
};

const RUNNER_RULES = [
  {
    match: (command: string, args: readonly string[]) =>
      command === "git" && args.includes("--git-common-dir"),
    result: { stdout: "/repo/.git\n" },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args.includes("rate_limit"),
    result: { stdout: "{}" },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args[0] === "issue",
    result: { stdout: JSON.stringify([ISSUE]) },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args.includes("graphql"),
    result: {
      stdout: JSON.stringify({
        data: {
          search: {
            issueCount: 0,
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [],
          },
        },
      }),
    },
  },
  { match: () => true, result: { stdout: "[]" } },
];

function setup() {
  const out: string[] = [];
  const err: string[] = [];
  const fs = new MemoryFileSystem();
  fs.files.set(CONFIG, JSON.stringify({ ownerLogin: "junners" }));
  fs.files.set(OVERLAY, "not json {");
  fs.files.set(CURSOR, JSON.stringify(SEEDED_CURSOR));
  let ids = 0;
  const context = contextWith(
    {
      runner: new FakeRunner(RUNNER_RULES),
      clock: {
        now: () => new Date("2026-01-05T00:00:00.000Z"),
        sleep: () => Promise.resolve(),
      },
      fs,
      root: () => Promise.resolve("/repo"),
      ids: { next: () => `id-${++ids}` },
      env: {},
      cwd: "/repo",
      stdin: () => Promise.resolve(""),
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    { repo: REPO },
  );
  return { context, fs, err: () => err.join("") };
}

const ledgerLines = (fs: MemoryFileSystem) =>
  (fs.files.get(LEDGER) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

describe("ledger poll-github with a broken local overlay", () => {
  it("keeps the first step's GitHub records in the ledger, moves no outcome cursor, and prints the overlay's cause and fix", async () => {
    const { context, fs, err } = setup();

    expect(await ledgerCommands["poll-github"]?.run(context)).toBe(1);

    const records = ledgerLines(fs);
    expect(records.map((event) => event["kind"])).toEqual(
      expect.arrayContaining(["issue.opened", "issue.closed"]),
    );
    expect(JSON.stringify(records)).not.toContain("secret title");
    expect(JSON.parse(fs.files.get(CURSOR) ?? "{}")).toMatchObject(
      SEEDED_CURSOR,
    );
    expect(err()).toContain(
      "The local overlay cannot be read, so the marker-known-authors flag cannot be read.",
    );
    expect(err()).toContain("Fix the syntax, then rerun.");
  });
});
