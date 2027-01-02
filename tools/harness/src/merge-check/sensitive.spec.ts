import { describe, expect, it } from "vitest";
import { sensitiveKinds } from "./sensitive.js";

describe("sensitiveKinds", () => {
  it("marks a change of a secrets folder as sensitive", () => {
    expect(sensitiveKinds(["apps/secrets-api/src/main/kotlin/App.kt"])).toEqual(
      ["secrets"],
    );
  });

  it("does not mark a change of a README file", () => {
    expect(sensitiveKinds(["README.md"])).toEqual([]);
  });

  it("does not mark a folder whose name only starts with secret", () => {
    expect(sensitiveKinds(["apps/secretary/src/Notes.kt"])).toEqual([]);
  });

  it("marks a change of a GitHub workflow as workflows", () => {
    expect(sensitiveKinds([".github/workflows/check.yml"])).toEqual([
      "workflows",
    ]);
  });

  it("marks a change of security code as security", () => {
    expect(sensitiveKinds(["tools/kore/src/security/Vault.ts"])).toEqual([
      "security",
    ]);
  });

  it("marks a change of access rights as rights", () => {
    expect(
      sensitiveKinds([
        "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/access/Grants.kt",
      ]),
    ).toEqual(["rights"]);
  });

  it("marks a change of the merge check as guards", () => {
    expect(
      sensitiveKinds(["tools/harness/src/merge-check/sensitive.ts"]),
    ).toEqual(["guards"]);
  });

  it("names each kind once, in the order of the list", () => {
    expect(
      sensitiveKinds([
        ".github/workflows/check.yml",
        "apps/secrets-api/src/main/kotlin/App.kt",
        "tools/kore/src/security/Vault.ts",
        "apps/secrets-api/charts/workload/values.yaml",
      ]),
    ).toEqual(["security", "secrets", "workflows"]);
  });

  it("marks nothing for an empty change", () => {
    expect(sensitiveKinds([])).toEqual([]);
  });
});
