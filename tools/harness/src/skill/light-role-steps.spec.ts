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
      "session spawn --role judge --name <name> --pr <pr> --idea <idea> --brief-file <file> --model claude-sonnet-5-5",
    );
  });
});

const WRITER_LIGHT_CONDITION =
  "When `review run --branch HEAD --pattern <pattern>` says the change is light";

describe("the writer's light step", () => {
  it("starts each light step with the review run condition", () => {
    const bullets = bulletsOf(sectionOf(writer, "Light pull requests"));
    expect(bullets.length).toBeGreaterThan(0);
    expect(
      bullets.filter(
        (bullet) => !bullet.startsWith(`- ${WRITER_LIGHT_CONDITION}`),
      ),
    ).toEqual([]);
  });

  it("names the line that review run prints for a light change", () => {
    const bullets = bulletsOf(sectionOf(writer, "Light pull requests")).join(
      "\n",
    );
    expect(bullets).toContain("no principles-review pane started");
  });

  it("skips the branch review for a light change, so it fixes no findings and reruns no review", () => {
    const bullets = bulletsOf(sectionOf(writer, "Light pull requests")).join(
      "\n",
    );
    expect(bullets).toMatch(/skip the branch review[\s\S]*fix no findings/);
    expect(bullets).toMatch(/fix no findings[\s\S]*rerun no review/);
  });

  it("opens the pull request for a light change without a second review", () => {
    const bullets = bulletsOf(sectionOf(writer, "Light pull requests")).join(
      "\n",
    );
    expect(bullets).toContain("harness pr open");
  });

  it("runs review run with the pattern, so the light check can run at all", () => {
    expect(writer).toContain(
      "`node skills/bin/harness.mjs review run --branch HEAD --pattern <pattern>`",
    );
  });
});
