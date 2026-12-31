import { createPublicKey } from "node:crypto";
import { expect, test } from "vitest";
import { backupSigningKeys } from "./backup-signing-keys.js";

test("each environment lists a key name and version once, each as a PEM public key", () => {
  for (const [environment, list] of Object.entries(backupSigningKeys)) {
    const identities = list.map((key) => `${key.name} version ${key.version}`);
    expect(new Set(identities).size, environment).toBe(identities.length);
    for (const key of list) {
      expect(key.publicKey, environment).toMatch(/^-----BEGIN PUBLIC KEY-----/);
      expect(() => createPublicKey(key.publicKey), environment).not.toThrow();
    }
  }
});
