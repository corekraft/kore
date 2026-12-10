import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const repo = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

describe("the judge definition says a new refusal is no behaviour change on developer tooling", () => {
  it("states that a new refusal on developer tooling does not contradict no-behaviour-change", () => {
    const judge = repo(".claude/agents/judge.md");
    expect(judge).toContain(
      "On developer tooling, a new refusal does not contradict `no-behaviour-change`.",
    );
  });
});
