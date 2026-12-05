import { describe, expect, it, vi } from "vitest";
import { carriedOfPort } from "../src/cli/index.js";

type Context = Parameters<typeof carriedOfPort>[0];
type Ledger = Parameters<typeof carriedOfPort>[2];

const REPO = "corekraft/kore";

function contextReadingEmptyIssues(): Context {
  const run = vi.fn(async () => ({
    code: 0,
    stdout: JSON.stringify({ body: "", comments: [] }),
    stderr: "",
  }));
  return { deps: { runner: { run } } } as unknown as Context;
}

function ledgerWith(events: unknown[]) {
  const list = vi.fn(async (_filter: unknown) => ({ events, skipped: 0 }));
  return { list, ledger: { list } as unknown as Ledger };
}

describe("the carried round, for several decisions and a chain, reads the superseded events once", () => {
  it("answers each decision as before and reads the ledger's superseded events once for the run", async () => {
    const { list, ledger } = ledgerWith([
      { number: 10, supersedes: 9 },
      { number: 9, supersedes: 8 },
    ]);
    const context = contextReadingEmptyIssues();
    const decisions = [10, 9, 11, 8];

    const answers = [];
    for (const issue of decisions) {
      answers.push(await carriedOfPort(context, REPO, ledger)(issue));
    }

    expect(answers).toEqual(decisions.map(() => ({ value: undefined })));
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith({ kind: "decision.superseded" });
  });
});
