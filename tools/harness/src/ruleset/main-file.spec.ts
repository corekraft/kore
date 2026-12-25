import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DECLARED_DIR, parseDeclared } from "./declared.js";

const MAIN_FILE = new URL(
  `../../../../${DECLARED_DIR}/main.json`,
  import.meta.url,
);

const declaredMain = () =>
  parseDeclared(`${DECLARED_DIR}/main.json`, readFileSync(MAIN_FILE, "utf8"));

describe("the declared main ruleset file", () => {
  it("keeps a judge approval from surviving a push to main", () => {
    const rule = (
      declaredMain()["rules"] as {
        type: string;
        parameters?: Record<string, unknown>;
      }[]
    ).find((r) => r.type === "pull_request");
    expect(rule?.parameters?.["dismiss_stale_reviews_on_push"]).toBe(true);
  });

  it("keeps the strict status check policy off, as the live main ruleset has it", () => {
    const rule = (
      declaredMain()["rules"] as {
        type: string;
        parameters?: Record<string, unknown>;
      }[]
    ).find((r) => r.type === "required_status_checks");
    expect(rule?.parameters?.["strict_required_status_checks_policy"]).toBe(
      false,
    );
  });
});
