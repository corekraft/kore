import { expect, test, vi } from "vitest";
import {
  captureCertificateSecret,
  certificateCaptureObject,
  certificateSecrets,
  type CertificateCaptureOptions,
} from "./certificate-capture.js";
import type { ObjectStore } from "./backup-s3.js";
import {
  CERT_END_DATE,
  CERT_NAMES,
  kubectlList,
  tlsSecret,
} from "../testing/index.js";

const NOW = new Date("2026-12-17T04:05:06.000Z");
const OBJECT =
  "nonprod/certificate-capture/kore-platform-wildcard-tls/2026-12-17T04-05-06Z.json.age";
const VPS_RECIPIENT = `age1${"q".repeat(58)}`;
const RECOVERY_RECIPIENT = `age1${"p".repeat(58)}`;
const RULE_RECIPIENTS = [VPS_RECIPIENT, RECOVERY_RECIPIENT];
const CIPHERTEXT = "AGE-ENCRYPTED-SECRET";
const SECRET_JSON = JSON.stringify(tlsSecret("kore-platform-wildcard-tls"));

function captureWith(
  features: Record<string, boolean>,
  recipients: readonly string[] = RULE_RECIPIENTS,
) {
  const put = vi.fn<ObjectStore["put"]>(async () => {});
  const encrypt = vi.fn<CertificateCaptureOptions["encrypt"]>(
    async () => CIPHERTEXT,
  );
  const options: CertificateCaptureOptions = {
    environment: { name: "nonprod", features },
    recipients,
    store: { put },
    encrypt,
    now: () => NOW,
  };
  return { options, put, encrypt };
}

test("lists each cert-manager TLS Secret with its issuer annotations, names and end date", () => {
  const listed = certificateSecrets(
    kubectlList([tlsSecret("kore-platform-wildcard-tls")]),
  );
  expect(listed).toEqual({
    captured: [
      {
        name: "kore-platform-wildcard-tls",
        issuer: {
          name: "letsencrypt-production",
          kind: "ClusterIssuer",
          group: "cert-manager.io",
        },
        names: CERT_NAMES,
        endDate: CERT_END_DATE,
      },
    ],
    skipped: [],
  });
});

const NOT_A_SECRET_LIST =
  "the kubectl output is not a Secret list, so no Secret can be listed; run kubectl get secrets -o json and read its output";

test("refuses a list that has no items array", () => {
  expect(() => certificateSecrets(JSON.stringify({ kind: "Secret" }))).toThrow(
    NOT_A_SECRET_LIST,
  );
});

test("refuses a list whose items are not Secret objects", () => {
  expect(() =>
    certificateSecrets(JSON.stringify({ items: ["not-a-secret"] })),
  ).toThrow(NOT_A_SECRET_LIST);
});

test("skips the ACME account key Secret by name and says so", () => {
  const accountKey = {
    metadata: { name: "letsencrypt-production-account-key" },
    type: "Opaque",
  };
  expect(certificateSecrets(kubectlList([accountKey]))).toEqual({
    captured: [],
    skipped: [
      {
        name: "letsencrypt-production-account-key",
        reason:
          "the ACME account key is never captured: a new account costs no certificate order, and the key stays out of the store",
      },
    ],
  });
});

test("does not list a Secret that cert-manager did not issue", () => {
  const plain = { metadata: { name: "app-config" }, type: "Opaque", data: {} };
  expect(certificateSecrets(kubectlList([plain]))).toEqual({
    captured: [],
    skipped: [],
  });
});

test("names each object under its own prefix for its environment", () => {
  expect(
    certificateCaptureObject(
      "nonprod",
      "kore-platform-wildcard-tls",
      "2026-12-17T04-05-06Z",
    ),
  ).toBe(OBJECT);
});

test("refuses a real capture while certificate-capture is off, and stores nothing", async () => {
  const { options, put, encrypt } = captureWith({
    "certificate-capture": false,
  });
  await expect(
    captureCertificateSecret(options, {
      name: "kore-platform-wildcard-tls",
      json: SECRET_JSON,
    }),
  ).rejects.toThrow("certificate-capture is off in nonprod");
  expect(encrypt).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

test("encrypts the Secret to the recovery recipient, the second entry of the creation rule, and never to the vps recipient", async () => {
  const { options, encrypt } = captureWith({
    "certificate-capture": true,
  });
  await captureCertificateSecret(options, {
    name: "kore-platform-wildcard-tls",
    json: SECRET_JSON,
  });
  expect(encrypt).toHaveBeenCalledWith([RECOVERY_RECIPIENT], SECRET_JSON);
  expect(encrypt.mock.calls[0]?.[0]).not.toContain(VPS_RECIPIENT);
});

test("writes an object encrypted to exactly one recipient, and stores only the ciphertext under the environment prefix", async () => {
  const { options, put, encrypt } = captureWith({
    "certificate-capture": true,
  });
  const key = await captureCertificateSecret(options, {
    name: "kore-platform-wildcard-tls",
    json: SECRET_JSON,
  });
  expect(key).toBe(OBJECT);
  expect(encrypt).toHaveBeenCalledTimes(1);
  expect(encrypt.mock.calls[0]?.[0]).toHaveLength(1);
  expect(put).toHaveBeenCalledTimes(1);
  expect(put).toHaveBeenCalledWith(
    OBJECT,
    Buffer.from(CIPHERTEXT),
    "application/octet-stream",
  );
});

test("refuses a creation rule that does not list exactly the vps and the recovery recipient, and encrypts nothing", async () => {
  const cases: string[][] = [
    [RECOVERY_RECIPIENT],
    [VPS_RECIPIENT, RECOVERY_RECIPIENT, `age1${"r".repeat(58)}`],
  ];
  for (const recipients of cases) {
    const { options, put, encrypt } = captureWith(
      { "certificate-capture": true },
      recipients,
    );
    await expect(
      captureCertificateSecret(options, {
        name: "kore-platform-wildcard-tls",
        json: SECRET_JSON,
      }),
    ).rejects.toThrow(
      `the certificate capture encrypts only to the recovery recipient, the second entry of the creation rule for this environment in .sops.yaml, so that rule must list exactly two recipients, the vps and then the recovery recipient; it lists ${recipients.length}`,
    );
    expect(encrypt).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  }
});
