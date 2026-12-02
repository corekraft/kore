import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { file } from "./tooling.fixtures.js";

describe("isTooling: lint and scanner config", () => {
  it.each([
    "sgconfig.yml",
    "ast-grep/rules/no-comments.yml",
    "infra/policies/semgrep/rules.yaml",
    "infra/policies/semgrep/tests/fixture.ts",
  ])("%s is tooling", (path) => {
    expect(isTooling(file(path))).toBe(true);
  });

  it("leaves an admission policy outside semgrep as product", () => {
    expect(isTooling(file("infra/policies/gatekeeper/limits.yaml"))).toBe(
      false,
    );
  });
});
