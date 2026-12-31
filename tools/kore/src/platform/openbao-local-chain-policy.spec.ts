import { describe, expect, test } from "vitest";
import {
  policyOfConfig,
  policyOfValues,
} from "./openbao-local-chain-policy.js";

const policy = 'path "sys/auth/bootstrap" {\n  capabilities = ["delete"]\n}\n';

const block = String.raw`initialize "bootstrap-policy" {
  request "write-policy" {
    operation = "update"
    path = "sys/policies/acl/bootstrap"
    data = {
      policy = "path \"sys/auth/bootstrap\" {\n  capabilities = [\"delete\"]\n}\n"
    }
  }
}
`;

const values = `server:
  config: |
${block
  .split("\n")
  .map((line) => `    ${line}`)
  .join("\n")}
`;

describe("policyOfConfig: the policy the bootstrap-policy block writes", () => {
  test("gives the policy text with its real line breaks and quotes", () => {
    expect(policyOfConfig(block)).toBe(policy);
  });

  test("refuses a config with no bootstrap-policy block, and names the block it looked for", () => {
    expect(() => policyOfConfig('initialize "bootstrap-auth" {}\n')).toThrow(
      /no initialize block named bootstrap-policy/,
    );
  });
});

describe("policyOfValues: the policy in the operator-login values file", () => {
  test("finds the server config that holds the bootstrap-policy block, and gives its policy", () => {
    expect(policyOfValues(values)).toBe(policy);
  });

  test("refuses a values file with no server config holding the block, and names the file", () => {
    expect(() =>
      policyOfValues("server:\n  config: |\n    ui = false\n"),
    ).toThrow(
      /infra\/environments\/local\/values\/openbao-operator-login\.yaml/,
    );
  });
});
