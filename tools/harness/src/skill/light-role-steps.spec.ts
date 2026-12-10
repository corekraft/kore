import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

const judge = read(".claude/agents/judge.md");
const productLead = read(".claude/agents/product-lead.md");
const writer = read(".claude/agents/writer.md");

const LIGHT_CONDITION = "When the precheck report's `light` field is true";

function sectionOf(markdown: string, heading: string): string {
  return (
    markdown.split("\n## ").find((part) => part.startsWith(`${heading}\n`)) ??
    ""
  );
}

function bulletsOf(section: string): string[] {
  return section.split("\n").filter((line) => line.startsWith("- "));
}

describe("the judge's light steps", () => {
  it("keeps the judge on Haiku, the model its definition starts it on by default", () => {
    expect(judge).toContain("\nmodel: claude-haiku-5-5\n");
  });

  it("starts each light step with the precheck report's light condition", () => {
    const bullets = bulletsOf(sectionOf(judge, "Light pull requests"));
    expect(bullets.length).toBeGreaterThan(0);
    expect(
      bullets.filter((bullet) => !bullet.startsWith(`- ${LIGHT_CONDITION}`)),
    ).toEqual([]);
  });

  it("reads AGENTS.md and applies each rule of the principles review to a light pull request", () => {
    const section = sectionOf(judge, "Light pull requests");
    expect(section).toContain("`AGENTS.md`");
    expect(section).toContain("each rule of [the principles review]");
  });

  it("sends a rule break back to the writer under the rule-break category", () => {
    const bullets = bulletsOf(sectionOf(judge, "Light pull requests")).join(
      "\n",
    );
    expect(bullets).toMatch(/rule break[\s\S]*`rule-break`/);
  });

  it("refuses light for a changed line that a live caller reaches while its flag is off", () => {
    const bullets = bulletsOf(sectionOf(judge, "Light pull requests")).join(
      "\n",
    );
    expect(bullets).toMatch(/refuse light[\s\S]*live caller[\s\S]*flag is off/);
  });
});

describe("the product lead's light steps", () => {
  it("starts each light step with the precheck report's light condition", () => {
    const bullets = bulletsOf(sectionOf(productLead, "Light pull requests"));
    expect(bullets.length).toBeGreaterThan(0);
    expect(
      bullets.filter((bullet) => !bullet.startsWith(`- ${LIGHT_CONDITION}`)),
    ).toEqual([]);
  });

  it("starts no reviewer and no challenger for a light pull request", () => {
    const bullets = bulletsOf(
      sectionOf(productLead, "Light pull requests"),
    ).join("\n");
    expect(bullets).toContain("no reviewer");
    expect(bullets).toContain("no challenger");
  });

  it("starts the light pull request's judge on the Sonnet model", () => {
    const bullets = bulletsOf(
      sectionOf(productLead, "Light pull requests"),
    ).join("\n");
    expect(bullets).toContain(
      "session spawn --role judge --pr <pr> --model claude-sonnet-5-5",
    );
  });
});

describe("the writer's light step", () => {
  it("opens the pull request without fixing findings when review run says the change is light", () => {
    const step9 =
      writer.split("\n\n").find((block) => block.startsWith("9. ")) ?? "";
    expect(step9).toMatch(
      /When `review run` says the change is light, open the PR now; otherwise fix findings/,
    );
  });
});
