import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { environmentRecipients } from "../../src/config/index.js";
import { captureCertificateSecret } from "../../src/cluster/index.js";
import { tlsSecret } from "../../src/testing/index.js";

const NOW = new Date("2026-12-17T04:05:06.000Z");
const CIPHERTEXT = "AGE-ENCRYPTED-SECRET";
const SECRET_JSON = JSON.stringify(tlsSecret("kore-platform-wildcard-tls"));
const REAL_DATA_ENVIRONMENTS = ["nonprod", "prod", "vps"];
const SOPS_CONFIG = fileURLToPath(
  new URL("../../../../.sops.yaml", import.meta.url),
);

async function sopsRecipientsOf(name: string): Promise<string[]> {
  const text = await readFile(SOPS_CONFIG, "utf8");
  const recipients = environmentRecipients(text, name);
  if (recipients === undefined) {
    throw new Error(`.sops.yaml has no creation rule for ${name}`);
  }
  return recipients;
}

async function realDataRulesExcept(name: string): Promise<string[][]> {
  const rules: string[][] = [];
  for (const other of REAL_DATA_ENVIRONMENTS) {
    if (other !== name) {
      rules.push(await sopsRecipientsOf(other));
    }
  }
  return rules;
}

test("accepts the real creation rules of nonprod and prod in .sops.yaml, and encrypts to the recovery recipient of each", async () => {
  for (const name of ["nonprod", "prod"]) {
    const recipients = await sopsRecipientsOf(name);
    const encrypt = vi.fn<
      (recipients: readonly string[], plaintext: string) => Promise<string>
    >(async () => CIPHERTEXT);
    await captureCertificateSecret(
      {
        environment: { name, features: { "certificate-capture": true } },
        recipients,
        otherRealDataRules: await realDataRulesExcept(name),
        store: { put: vi.fn(async () => {}), list: vi.fn(async () => []) },
        encrypt,
        now: () => NOW,
      },
      { name: "kore-platform-wildcard-tls", json: SECRET_JSON },
    );
    expect(encrypt).toHaveBeenCalledWith([recipients[1]], SECRET_JSON);
  }
});
