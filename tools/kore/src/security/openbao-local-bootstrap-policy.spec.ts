import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { repoRoot } from "./openbao-bootstrap-removal-fixtures.js";

const localLoginPath =
  "infra/environments/local/values/openbao-operator-login.yaml";
const nonprodLoginPath =
  "infra/environments/nonprod/values/openbao-operator-login.yaml";

async function bootstrapPolicyOf(path: string): Promise<string> {
  const values = JSON.parse(await readFile(join(repoRoot, path), "utf8")) as {
    server?: { ha?: { raft?: { config?: string } } };
  };
  const config = values.server?.ha?.raft?.config ?? "";
  const match =
    /write-bootstrap-policy[\s\S]*?policy = "((?:[^"\\]|\\.)*)"/.exec(config);
  if (match === null) {
    throw new Error(`${path} holds no write-bootstrap-policy request`);
  }
  return (match[1] ?? "").replace(/\\"/g, '"').replace(/\\n/g, "\n");
}

function capabilitiesOf(policy: string, path: string): string[] | undefined {
  const block = new RegExp(
    `path "${path}" \\{\\s*capabilities = \\[([^\\]]*)\\]`,
  );
  const match = block.exec(policy);
  if (match === null) {
    return undefined;
  }
  return (match[1] ?? "")
    .split(",")
    .map((capability) => capability.trim().replace(/^"|"$/g, ""));
}

describe("the local bootstrap policy reads the kubernetes auth mount", () => {
  test("the bootstrap login gets exactly the read capability on sys/mounts/auth/kubernetes", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(capabilitiesOf(policy, "sys/mounts/auth/kubernetes")).toEqual([
      "read",
    ]);
  });

  test("the kubernetes auth mount is named once in the bootstrap policy, so the read grants no other right", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(policy.split('path "sys/mounts/auth/kubernetes"').length - 1).toBe(
      1,
    );
  });

  test("the bootstrap login gets exactly the read capability on sys/mounts/auth/kubernetes/tune", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(capabilitiesOf(policy, "sys/mounts/auth/kubernetes/tune")).toEqual([
      "read",
    ]);
  });

  test("the kubernetes auth mount tune path is named once in the bootstrap policy", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(
      policy.split('path "sys/mounts/auth/kubernetes/tune"').length - 1,
    ).toBe(1);
  });

  test("the kubernetes auth method keeps its own rights, unchanged by the mount read", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(capabilitiesOf(policy, "sys/auth/kubernetes")).toEqual([
      "create",
      "update",
      "read",
      "sudo",
    ]);
  });
});

describe("the local bootstrap policy reads and deletes its own policy", () => {
  test("the bootstrap login gets exactly the read and delete capabilities on sys/policies/acl/bootstrap", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(capabilitiesOf(policy, "sys/policies/acl/bootstrap")).toEqual([
      "read",
      "delete",
    ]);
  });
});

describe("the local bootstrap policy lets the operator token revoke only itself", () => {
  test("the bootstrap login gets exactly the update capability on auth/token/revoke-self", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(capabilitiesOf(policy, "auth/token/revoke-self")).toEqual([
      "update",
    ]);
  });

  test("the bootstrap policy names no revoke of another token, by id or by accessor", async () => {
    const policy = await bootstrapPolicyOf(localLoginPath);
    expect(capabilitiesOf(policy, "auth/token/revoke")).toBeUndefined();
    expect(
      capabilitiesOf(policy, "auth/token/revoke-accessor"),
    ).toBeUndefined();
  });

  test("the nonprod bootstrap policy names no revoke-self, so the nonprod login stays unchanged", async () => {
    const policy = await bootstrapPolicyOf(nonprodLoginPath);
    expect(capabilitiesOf(policy, "auth/token/revoke-self")).toBeUndefined();
  });
});
