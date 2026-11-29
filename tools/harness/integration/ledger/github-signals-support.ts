import type { Runner } from "../../src/runtime/index.js";
import { MemoryFileSystem } from "../../src/testing/index.js";
import { Ledger } from "../../src/ledger/index.js";
import { pollSignals } from "../../src/ledger/index.js";

const PATH = "/repo/.kore/state/ledger.jsonl";

/** A JSON value gh prints, or a function that answers by the call's arguments. */
type Answer = unknown;

/** The query of a `gh api` path the call names, as the URL parses it. */
export const queryOf = (text: string) =>
  new URLSearchParams(/\?(\S*)/.exec(text)?.[1] ?? "");

/** The runs API's answer for the page a call asks for: `runs` split into pages of 100, and the total. */
export function runsPage(runs: unknown[], text: string) {
  const page = Number(queryOf(text).get("page") ?? 1);
  return {
    total_count: runs.length,
    workflow_runs: runs.slice((page - 1) * 100, page * 100),
  };
}

/** The GraphQL pull request search's answer: one page holding these pull requests. */
export const prSearch = (nodes: unknown[]) => ({
  data: {
    search: {
      issueCount: nodes.length,
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes,
    },
  },
});

/**
 * Answers each `gh` call by a fragment of its arguments; anything else is an empty list, or an empty
 * pull request search. A workflow's run list is paged by the call's page.
 */
export function setup(answers: Record<string, Answer>, code = 0) {
  const fs = new MemoryFileSystem();
  const clock = {
    now: () => new Date("2026-02-01T00:00:00Z"),
    sleep: () => Promise.resolve(),
  };
  let n = 0;
  const ledger = new Ledger(fs, clock, { next: () => `id-${++n}` }, PATH);
  const calls: string[] = [];
  const runner: Runner = {
    run(_command, args) {
      const text = args.join(" ");
      calls.push(text);
      const key = Object.keys(answers).find((k) => text.includes(k));
      const fallback = text.includes("is:pr") ? prSearch([]) : [];
      const answer = key === undefined ? fallback : answers[key];
      if (typeof answer === "function") {
        const got = (answer as (t: string) => object)(text) as {
          stdout?: string;
          stderr?: string;
          code?: number;
        };
        return Promise.resolve({ stdout: "", stderr: "", code: 0, ...got });
      }
      const listing =
        text.includes("/actions/workflows/") && Array.isArray(answer);
      return Promise.resolve({
        stdout: JSON.stringify(listing ? runsPage(answer, text) : answer),
        stderr: code === 0 ? "" : "boom",
        code,
      });
    },
  } as Runner;
  const poll = (since?: string) =>
    pollSignals({
      ledger,
      runner,
      clock,
      fs,
      repo: "corekraft/kore",
      owner: "junners",
      ...(since === undefined ? {} : { since }),
    });
  const stored = async () => (await ledger.list({})).events;
  return { poll, stored, calls, ledger };
}

/** A run as the runs API lists it, with a title that must never be recorded. */
export const run = (
  id: number,
  conclusion: string,
  updatedAt: string,
  attempt = 1,
) => ({
  id,
  conclusion,
  updated_at: updatedAt,
  run_attempt: attempt,
  display_title: "secret title",
});
