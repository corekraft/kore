import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { environmentRecipients, loadRepository } from "../src/config/index.js";

const RECIPIENT = /^age1[02-9ac-hj-np-z]{58}$/;
const NONPROD_RECIPIENT =
  "age1u3q0sm4hkq4h4kr6khe9xungh9wttz9u963g00t0pe56r3f4hc8s7apfy6";
const PROD_RECIPIENT =
  "age1h6uwxh4zzme5z7zan66wzwhhevxn8uqa2mvuavsuswk50z8afpaq8m9ncx";
const OWNER_RECOVERY_RECIPIENT =
  "age1fj5rf7qrnp2l90fauyh3fqkj5kanezt5ap8d8vkrnwc677pd8gqsk40hcz";

function secretsPathRegex(config: string, environment: string): RegExp {
  const rule = config
    .split(/^\s*-\s+path_regex:/m)
    .find((chunk) => chunk.includes(`environments/${environment}/secrets/`));
  const pattern = rule?.match(/^\s*(\S+)/)?.[1];
  assert.ok(pattern, `the ${environment} creation rule names a path_regex`);
  return new RegExp(pattern);
}

async function read(path: string): Promise<string> {
  const { root } = await loadRepository("local");
  return readFile(join(root, path), "utf8");
}

function localRecipients(config: string): string[] {
  const rule = config
    .split(/^\s*-\s+path_regex:/m)
    .find((chunk) => chunk.includes("environments/local/secrets/"));
  const age = rule?.match(/^\s+age: (.+)$/m)?.[1];
  assert.ok(age, "the local creation rule names an age recipient");
  return age.split(",").map((entry) => entry.trim());
}

test("the local SOPS rule encrypts to real age recipients, not the placeholder", async () => {
  const config = await read(".sops.yaml");
  assert.doesNotMatch(config, /AGE-RECIPIENT-MUST-BE-CONFIGURED/);
  const recipients = localRecipients(config);
  assert.ok(recipients.length >= 1);
  for (const recipient of recipients) {
    assert.match(recipient, RECIPIENT);
  }
});

test("the nonprod SOPS rule encrypts to the nonprod recipient and the owner recovery recipient", async () => {
  assert.deepEqual(environmentRecipients(await read(".sops.yaml"), "nonprod"), [
    NONPROD_RECIPIENT,
    OWNER_RECOVERY_RECIPIENT,
  ]);
});

test("the prod SOPS rule encrypts to the prod recipient and the owner recovery recipient", async () => {
  assert.deepEqual(environmentRecipients(await read(".sops.yaml"), "prod"), [
    PROD_RECIPIENT,
    OWNER_RECOVERY_RECIPIENT,
  ]);
});

test("the nonprod SOPS rule's path covers the nonprod secrets and no prod or vps secret", async () => {
  const path = secretsPathRegex(await read(".sops.yaml"), "nonprod");
  assert.ok(path.test("infra/environments/nonprod/secrets/app.enc.yaml"));
  assert.ok(!path.test("infra/environments/prod/secrets/app.enc.yaml"));
  assert.ok(!path.test("infra/environments/vps/secrets/app.enc.yaml"));
});

test("the prod SOPS rule's path covers the prod secrets and no nonprod or vps secret", async () => {
  const path = secretsPathRegex(await read(".sops.yaml"), "prod");
  assert.ok(path.test("infra/environments/prod/secrets/app.enc.yaml"));
  assert.ok(!path.test("infra/environments/nonprod/secrets/app.enc.yaml"));
  assert.ok(!path.test("infra/environments/vps/secrets/app.enc.yaml"));
});

test("the committed local canary secret is SOPS-encrypted to every local recipient", async () => {
  const recipients = localRecipients(await read(".sops.yaml"));
  const canary = await read(
    "infra/environments/local/secrets/sops-canary.enc.yaml",
  );
  assert.match(canary, /^sops:$/m);
  for (const recipient of recipients) {
    assert.ok(canary.includes(`recipient: ${recipient}`));
  }
  assert.match(canary, /^\s+canary: ENC\[AES256_GCM,/m);
  assert.doesNotMatch(canary, /BEGIN AGE ENCRYPTED FILE[\s\S]*AGE-SECRET-KEY/);
});
