import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  gatherReleaseFacts,
  proveRelease,
  type ReleaseFacts,
} from "../../src/judge/index.js";

const REPO = "corekraft/kore";
const H = "5cf802fed46638859bab424c7a0b014f2e38fa0a";

const recorded = JSON.parse(
  readFileSync(
    new URL("../fixtures/release-3802.json", import.meta.url),
    "utf8",
  ),
) as Record<string, string>;

const replay = (args: readonly string[]): Promise<string> => {
  const path = (args[1] === "-H" ? args[3] : args[1]) ?? "";
  const answer = recorded[path];
  return answer === undefined
    ? Promise.reject(new Error(`not recorded: ${args.join(" ")}`))
    : Promise.resolve(answer);
};

const release = (): Promise<ReleaseFacts> =>
  gatherReleaseFacts(replay, REPO, 3802);

const signedAs = (facts: ReleaseFacts, committer: string): ReleaseFacts => ({
  ...facts,
  head: { ...facts.head, committer },
});

const asRuleTwoAsks = async () =>
  signedAs(await release(), "github-actions[bot]");

const PASS = {
  ok: true,
  paths: [".release-please-manifest.json", "CHANGELOG.md"],
};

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

  it("stops at rule 2 alone, because GitHub names web-flow as the committer", async () => {
    expect(proveRelease(await release())).toEqual({
      ok: false,
      rule: 2,
      reason:
        'the head commit committer is "web-flow", not "github-actions[bot]"',
    });
  });

  it("passes every other rule when only the committer is replaced", async () => {
    expect(proveRelease(await asRuleTwoAsks())).toEqual(PASS);
  });

  it("fails on a feat after the parent of the head", async () => {
    const facts = afterParent(await asRuleTwoAsks(), "feat: arrive late");

    expect(proveRelease(facts)).toEqual({
      ok: false,
      rule: 13,
      reason: "commit 1a7e000 has no bullet",
    });
  });

  it("passes a chore after the parent of the head that has no marker", async () => {
    const facts = afterParent(await asRuleTwoAsks(), "chore: arrive late");

    expect(proveRelease(facts)).toEqual(PASS);
  });
});
