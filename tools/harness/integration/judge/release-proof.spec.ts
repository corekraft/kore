import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  gatherReleaseFacts,
  proveRelease,
  type ReleaseFacts,
} from "../../src/judge/index.js";
import {
  closingReferencesIn,
  withoutClosingWords,
} from "../../src/judge/release-closing-words.js";

const REPO = "corekraft/kore";
const H = "5cf802fed46638859bab424c7a0b014f2e38fa0a";

const recorded = JSON.parse(
  readFileSync(
    new URL("../fixtures/release-3802.json", import.meta.url),
    "utf8",
  ),
) as Record<string, string>;

const replay = (args: readonly string[]): Promise<string> => {
  const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
  const answer = recorded[path];
  return answer === undefined
    ? Promise.reject(new Error(`not recorded: ${args.join(" ")}`))
    : Promise.resolve(answer);
};

const release = (): Promise<ReleaseFacts> =>
  gatherReleaseFacts(replay, REPO, 3802);

const PASS = {
  ok: true,
  paths: [".release-please-manifest.json", "CHANGELOG.md"],
};

const withRewrittenBody = (facts: ReleaseFacts): ReleaseFacts => ({
  ...facts,
  pull: {
    ...facts.pull,
    body:
      facts.pull.body === null ? null : withoutClosingWords(facts.pull.body),
  },
});

const afterParent = (facts: ReleaseFacts, message: string): ReleaseFacts => {
  const late = { sha: "1a7e".padEnd(40, "0"), message };
  return {
    ...facts,
    range: {
      total: facts.range.total + 1,
      commits: [...facts.range.commits, late],
    },
  };
};

describe("the release content proof on the recorded 0.52.0 pull request", () => {
  it("reads it against H, the parent of its merge commit", async () => {
    const facts = await release();

    expect(facts.head.parents).toEqual([H]);
    expect(facts.releaseBase).toBe(facts.tag);
    expect(facts.range.commits).toHaveLength(19);
    expect(facts.range.commits.at(-1)?.sha).toBe(H);
  });

  it("refuses the same facts for a closed pull request that was never merged", async () => {
    const facts = await release();
    const pull = { ...facts.pull, merged: false };

    expect([facts.pull.state, facts.pull.merged]).toEqual(["closed", true]);
    expect(proveRelease({ ...facts, pull })).toMatchObject({
      ok: false,
      rule: 1,
    });
  });

  it("passes with its real committer, message and activity entries", async () => {
    const facts = await release();

    expect([facts.head.committer, facts.head.message, facts.headMoves]).toEqual(
      ["web-flow", "chore(main): release 0.52.0", ["github-actions[bot]"]],
    );
    expect(proveRelease(withRewrittenBody(facts))).toEqual(PASS);
  });

  it("refuses the body as recorded, since it still holds closing words", async () => {
    const facts = await release();

    expect(closingReferencesIn(facts.pull.body ?? "").length).toBeGreaterThan(
      0,
    );
    expect(proveRelease(facts)).toMatchObject({ ok: false, rule: 18 });
  });

  it("fails on a feat after the parent of the head", async () => {
    const facts = afterParent(await release(), "feat: arrive late");

    expect(proveRelease(facts)).toEqual({
      ok: false,
      rule: 13,
      reason: "commit 1a7e000 has no bullet",
    });
  });

  it("passes a chore after the parent of the head that has no marker", async () => {
    const facts = afterParent(
      withRewrittenBody(await release()),
      "chore: arrive late",
    );

    expect(proveRelease(facts)).toEqual(PASS);
  });
});
