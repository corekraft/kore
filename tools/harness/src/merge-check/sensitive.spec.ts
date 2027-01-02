import { describe, expect, it } from "vitest";
import { sensitiveKinds } from "./sensitive.js";

const REAL_PATHS: ReadonlyArray<readonly [string, string[]]> = [
  ["infra/charts/platform-apis/templates/namespace-rbac.yaml", ["rights"]],
  ["infra/charts/platform-apis/templates/appproject-rbac.yaml", ["rights"]],
  [
    "infra/tofu/stacks/openbao-vault/signin-test-job-policy.hcl",
    ["secrets", "rights", "guards"],
  ],
  [
    "infra/charts/golden-path-workload/templates/service-env-secrets.yaml",
    ["secrets"],
  ],
  [".sops.yaml", ["secrets"]],
  ["tools/harness/src/judge/activation-entry.ts", ["guards"]],
  ["tools/harness/src/hook/feedback.ts", ["guards"]],
  ["tools/harness/src/ruleset/branch-rules.ts", ["guards"]],
  ["infra/tofu/stacks/openbao-vault/main.tf", ["secrets"]],
  [
    "apps/lanes/src/main/kotlin/dev/kore/lanes/credentials/CredentialSource.kt",
    ["secrets"],
  ],
  [
    "infra/charts/platform-keycloak/templates/agent-runtime-owner-client.yaml",
    ["rights"],
  ],
  [
    "apps/lanes/src/main/kotlin/dev/kore/lanes/security/LaneGate.kt",
    ["security", "guards"],
  ],
  [
    "apps/undercurrent/bff/src/main/kotlin/dev/kore/bff/signin/SecurityConfiguration.kt",
    ["security", "rights"],
  ],
  ["apps/grants/src/main/approvers/ApprovalRights.kt", ["rights"]],
  ["tools/harness/src/approve/approver.ts", ["guards"]],
  ["tools/harness/src/sender/index.ts", ["guards"]],
  [
    "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/sandbox/CommandSignIn.kt",
    ["rights"],
  ],
  [
    "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/sandbox/SignInPort.kt",
    ["rights"],
  ],
  ["tools/kore/src/testing/proof-person-sign-in.ts", ["rights"]],
  ["infra/charts/admission-gate/values.yaml", ["guards"]],
  ["tools/kore/src/platform/admission-gate.ts", ["guards"]],
  ["tools/harness/src/flag/activation-gate.ts", ["guards"]],
  ["tools/harness/src/cli/judge-merge-verdict.ts", ["guards"]],
  ["tools/harness/src/decision/verdict-route.ts", ["guards"]],
  ["tools/harness/src/flag/activation-verdict.ts", ["guards"]],
  ["tools/harness/src/marker-author/trust.ts", ["guards"]],
  ["tools/kore/src/runtime/keychain.ts", ["secrets"]],
  ["tools/kore/src/images/registry-auth.ts", ["rights"]],
  ["tools/harness/src/runner-token/command.ts", ["secrets"]],
  [
    "infra/charts/platform-substrate/upstream/manifests/ate-install/ate-system-networkpolicies.yaml",
    ["security"],
  ],
  ["infra/charts/platform-substrate/patches/admission.yaml", ["guards"]],
  [
    "infra/charts/kore-external-gateway-admission/templates/koreexternalgatewayadmission.yaml",
    ["guards"],
  ],
  ["apps/flagger/src/main/kotlin/dev/kore/flagger/api/Callers.kt", ["rights"]],
  [
    "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/api/CallerResolver.kt",
    ["rights"],
  ],
];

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

  it("marks a change of a GitHub workflow as workflows and guards", () => {
    expect(sensitiveKinds([".github/workflows/check.yml"])).toEqual([
      "guards",
      "workflows",
    ]);
  });

  it("marks a change of security code as security", () => {
    expect(sensitiveKinds(["tools/kore/src/security/Signer.ts"])).toEqual([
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
    ).toEqual(["security", "secrets", "guards", "workflows"]);
  });

  it.each(REAL_PATHS)("marks %s as %j", (path, kinds) => {
    expect(sensitiveKinds([path])).toEqual(kinds);
  });

  it("marks the role, authorizer and sign-in files as rights", () => {
    const paths = [
      "infra/charts/opa-authorizer/templates/all.yaml",
      "apps/flagger/src/main/resources/roles.yaml",
      "infra/charts/platform-substrate/patches/narrowed-roles.yaml",
      "apps/undercurrent/bff/src/main/kotlin/dev/kore/bff/signin/SigninSettings.kt",
    ];
    for (const path of paths) {
      expect(sensitiveKinds([path])).toEqual(["rights"]);
    }
  });

  it("does not mark a gateway folder as a gate", () => {
    expect(sensitiveKinds(["infra/charts/gateway/values.yaml"])).toEqual([]);
  });

  it("marks nothing for an empty change", () => {
    expect(sensitiveKinds([])).toEqual([]);
  });
});
