import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { inboxItemOf } from "../src/decision/index.js";

const OPEN_BRIEFS = [3139, 3141, 3144, 3145, 3147, 3199] as const;

const HARD_LIMIT_QUESTIONS = [
  ["spend and accounts", "Can we open an account with the new vendor?"],
  ["spend", "Should we buy the domain?"],
  ["the charter", "May the loop edit ADR 0215?"],
  ["the matcher patterns", "Narrow a pattern in decision/hard-limits.ts?"],
] as const;

const FACTORY_QUESTIONS = [
  ["destruction of data", "Should we delete the retained database volumes?"],
  ["credentials and identities", "Should we rotate the gh token now?"],
  ["irreversible external actions", "Should we publish the release package?"],
  ["production activation", "Should I turn the app-delivery flag on in vps?"],
  ["the Safety section", "Should the Safety section of AGENTS.md change?"],
  ["the goal code", "Should the code that measures the goal change?"],
] as const;

async function brief(issue: number): Promise<string> {
  return readFile(
    new URL(`./fixtures/decision-charter/${issue}.md`, import.meta.url),
    "utf8",
  );
}

function routed(issue: number, body: string, charterOn: boolean): string {
  const item = inboxItemOf(
    {
      issue,
      title: `brief ${issue}`,
      opened: "2026-12-03T00:00:00Z",
      labels: ["shape:decision"],
      body,
      comments: [],
      unblocks: 0,
    },
    true,
    charterOn,
  );
  return item === undefined ? "advisor" : item.route;
}

describe("the charter matcher dry run", () => {
  it.each(OPEN_BRIEFS)(
    "routes open brief #%i to the advisor with the flag on, and to the owner with it off",
    async (issue) => {
      const body = await brief(issue);

      expect(routed(issue, body, true)).toBe("advisor");
      expect(routed(issue, body, false)).toBe("one-way");
    },
  );

  it.each(HARD_LIMIT_QUESTIONS)(
    "keeps a brief that names %s with the owner when the flag is on",
    async (_limit, question) => {
      const body = (await brief(3145)).replace(
        /### Question\n[\s\S]*?(?=\n### )/,
        `### Question\n${question}\n`,
      );

      expect(routed(3145, body, true)).toBe("one-way");
    },
  );

  it.each(FACTORY_QUESTIONS)(
    "routes a brief that names %s to the advisor when the flag is on, since only money stays with the owner",
    async (_limit, question) => {
      const body = (await brief(3145)).replace(
        /### Question\n[\s\S]*?(?=\n### )/,
        `### Question\n${question}\n`,
      );

      expect(routed(3145, body, true)).toBe("advisor");
    },
  );
});
