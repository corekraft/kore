import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DECLARED_DIR, type Json, parseDeclared } from "./declared.js";

const MAIN_FILE = new URL(
  `../../../../${DECLARED_DIR}/main.json`,
  import.meta.url,
);

type Rule = { type: string; parameters?: Json };

const isRule = (value: unknown): value is Rule =>
  typeof value === "object" &&
  value !== null &&
  "type" in value &&
  typeof value.type === "string";

const isRuleList = (value: unknown): value is Rule[] =>
  Array.isArray(value) && value.every(isRule);

const declaredRules = (): Rule[] => {
  const rules = parseDeclared(
    `${DECLARED_DIR}/main.json`,
    readFileSync(MAIN_FILE, "utf8"),
  )["rules"];
  if (!isRuleList(rules)) {
    throw new Error(
      `${DECLARED_DIR}/main.json must list each rule as an object with a string "type". Fix the file, then rerun.`,
    );
  }
  return rules;
};

describe("the declared main ruleset file", () => {
  it("keeps a judge approval from surviving a push to main", () => {
    const rule = declaredRules().find((r) => r.type === "pull_request");
    expect(rule?.parameters?.["dismiss_stale_reviews_on_push"]).toBe(true);
  });

  it("keeps the strict status check policy off, as the live main ruleset has it", () => {
    const rule = declaredRules().find(
      (r) => r.type === "required_status_checks",
    );
    expect(rule?.parameters?.["strict_required_status_checks_policy"]).toBe(
      false,
    );
  });
});
