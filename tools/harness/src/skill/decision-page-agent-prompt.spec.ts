import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const prompt = readFileSync(
  join(ROOT, ".claude/agents/decision-page.md"),
  "utf8",
);
const example = readFileSync(
  join(ROOT, "tools/harness/integration/fixtures/decision-page-example.json"),
  "utf8",
);

describe("the decision-page prompt has the agent write JSON and use the three page commands", () => {
  it("names check, render and publish with the issue and the file as operands", () => {
    expect(prompt).toContain(
      "node skills/bin/harness.mjs decision page check <n> .kore/report/decision-page-<n>.json",
    );
    expect(prompt).toContain(
      "node skills/bin/harness.mjs decision page render <n> .kore/report/decision-page-<n>.json --out",
    );
    expect(prompt).toContain(
      "node skills/bin/harness.mjs decision page publish <n> .kore/report/decision-page-<n>.json",
    );
  });

  it("says the agent writes JSON, never HTML, and that nothing in a value is markup", () => {
    expect(prompt).toContain("You write JSON, never HTML.");
    expect(prompt).toContain("Put no HTML or markdown in a value");
  });

  it("points at the example file the integration test renders", () => {
    expect(prompt).toContain(
      "tools/harness/integration/fixtures/decision-page-example.json",
    );
  });

  it("points at ADR 0229 and says the page asks only about money", () => {
    expect(prompt).toContain(
      "docs/decisions/0229-an-owner-decision-page-shows-finished-research-and-is-rendered-from-content.md",
    );
    expect(prompt).toContain("Ask the owner only about money");
  });

  it("describes a panel as a vertical flow with no ids and no links", () => {
    expect(prompt).toContain("A panel is a flow read from top to bottom");
    expect(prompt).toContain("`linkLabel`");
    expect(prompt).toContain("A panel has no ids and no links.");
    expect(prompt).not.toContain("box ids");
  });

  it("names the optional bill and the optional fields it lists, with no link label", () => {
    expect(prompt).toContain("`bill`");
    expect(prompt).toContain("a box's `linkLabel`");
    expect(prompt).not.toContain("a link's `label`");
  });

  it("names the four research results and says pending does not exist", () => {
    for (const result of ["pass", "work-needed", "fail", "unproven"]) {
      expect(prompt).toContain(`\`${result}\``);
    }
    expect(prompt).toContain("There is no `pending`");
  });

  it("names every top-level field of the page, so none is left for the agent to guess", () => {
    const fields = Object.keys(JSON.parse(example) as Record<string, unknown>);
    for (const field of fields) {
      expect(prompt).toContain(`\`${field}\``);
    }
  });

  it("says an unknown field and a link that is not https are refused", () => {
    expect(prompt).toContain("an unknown field is refused");
    expect(prompt).toContain("https");
  });
});

describe("the decision-page prompt writes no page for an unsettled item", () => {
  it("has the agent write no page while a check is not complete, and return the item", () => {
    expect(prompt).toContain(
      "When a check is not complete, stop and write no page.",
    );
    expect(prompt).toContain("Return the item to the factory");
    expect(prompt).toContain("name each missing check");
    expect(prompt).not.toContain("If you cannot finish a check");
  });

  it("keeps unproven for a finding only a live run can settle, and has it name the run", () => {
    expect(prompt).toContain(
      "`unproven` is only for a finding that only a live run can settle.",
    );
    expect(prompt).toContain(
      "Its `settledBy` links to the open issue that schedules that live run.",
    );
    expect(prompt).toContain(
      "`settledBy`, a `label` and an https `url` like `source`",
    );
    expect(prompt).toContain("a finding's `settledBy`");
  });

  it("lets the agent list only what is already decided, and never decide", () => {
    expect(prompt).toContain(
      "List here only what the advisor or a challenged brief already decided.",
    );
    expect(prompt).not.toContain("decide every other question first");
  });

  it("has the page ask for a spending ceiling when a factory choice can change the bill", () => {
    expect(prompt).toContain(
      "When a factory choice can change the bill, ask for a spending ceiling: the `reply` of that option contains the amount, as in `option 1, ceiling $5`.",
    );
  });

  it("says which issue settledBy may link and which amount a ceiling reply may hold", () => {
    expect(prompt).toContain(
      "an open issue, not a pull request and not the issue of this page.",
    );
    expect(prompt).toContain("or the reply reads as free text");
  });

  it("says what publish refuses before it writes, and that a flagged index stops the role", () => {
    expect(prompt).toContain(
      "Before it writes, it reads each `settledBy` issue and scans the page and the index for secrets.",
    );
    expect(prompt).toContain(
      "When the scan flags `index.html`, the match is in an issue title, which you may not edit: stop and report it.",
    );
  });

  it("has an open question or an uncited number stop the page, not reach the owner", () => {
    expect(prompt).toContain(
      "When a question that is not about money is still open, or you cannot cite a cost or a date, write no page and return the item to the factory.",
    );
    expect(prompt).not.toContain("is a question for the owner");
  });
});

describe("the decision-page prompt keeps its limits", () => {
  it("keeps the refusals: no merge, no label, no answer, no other comment path", () => {
    expect(prompt).toContain("Refuse anything outside this job");
    expect(prompt).toContain("merging, labelling, closing or editing an issue");
    expect(prompt).toContain("answering or recording a decision");
    expect(prompt).toContain(
      "posting a comment by any path other than `decision page publish`",
    );
  });

  it("gives the agent no HTML-era rules", () => {
    expect(prompt).not.toMatch(
      /Content-Security-Policy|<svg>|three link forms/,
    );
  });

  it("stays a Haiku role with the Write tool and no edit tool", () => {
    expect(prompt).toContain("model: claude-haiku-5-5");
    expect(prompt).toContain("tools: Bash, Glob, Grep, Read, Write");
  });
});
