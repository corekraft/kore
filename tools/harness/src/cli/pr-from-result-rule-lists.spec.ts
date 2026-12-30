import { describe, expect, it } from "vitest";
import {
  CREDENTIAL_MARKS,
  CREDENTIAL_PREFIX,
  NAME_LIMIT,
  PROD_TOKEN_PATTERN,
  SECRET_PATTERNS,
} from "./pr-from-result-rule-lists.js";

describe("the patterns that refuse a path or a file", () => {
  it("matches a fake GitHub token, built at run time, through its secret pattern", () => {
    const token = ["ghp", "_", "a".repeat(36)].join("");
    expect(SECRET_PATTERNS[0]?.test(token)).toBe(true);
  });

  it("refuses a changed path that names the prod folder, through the prod pattern", () => {
    expect(PROD_TOKEN_PATTERN.test("infra/prod/app.yaml")).toBe(true);
    expect(PROD_TOKEN_PATTERN.test("infra/product/app.yaml")).toBe(false);
  });

  it("keeps the name limit at 200 characters", () => {
    expect(NAME_LIMIT).toBe(200);
  });
});

describe("the credential marks", () => {
  it("names the credential prefix first and the three Claude token words after it", () => {
    expect(CREDENTIAL_PREFIX).toBe("sk-ant-");
    expect(CREDENTIAL_MARKS).toEqual([
      "sk-ant-",
      "claudeAiOauth",
      "accessToken",
      "refreshToken",
    ]);
  });
});
