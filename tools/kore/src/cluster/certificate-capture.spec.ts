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

const fixtures = vi.hoisted(() => ({
  certPem: `-----BEGIN CERTIFICATE-----
MIIBsTCCAVagAwIBAgIUbdIv6QQ9O1RMenasz13REVXAI40wCgYIKoZIzj0EAwIw
GTEXMBUGA1UEAwwOKi5leGFtcGxlLnRlc3QwHhcNMjYwMTAxMDAwMDAwWhcNMzYx
MjE0MjE0MDU4WjAZMRcwFQYDVQQDDA4qLmV4YW1wbGUudGVzdDBZMBMGByqGSM49
AgEGCCqGSM49AwEHA0IABLRHNFFTOFyfYUJ3OtNPKhILMd/CjlmfCVHb4is6xnZg
QZfDXyn2ZIsbTw9QQg1rsyIm9D/npUCbtn+41phB2/2jfDB6MB0GA1UdDgQWBBRg
xG43jnusa8NMC+KjgVHgPKRH8DAfBgNVHSMEGDAWgBRgxG43jnusa8NMC+KjgVHg
PKRH8DAPBgNVHRMBAf8EBTADAQH/MCcGA1UdEQQgMB6CDiouZXhhbXBsZS50ZXN0
ggxleGFtcGxlLnRlc3QwCgYIKoZIzj0EAwIDSQAwRgIhALMYKd8JLcxIDfYIw0U9
3DevNfgxu45OYX1/+S1CiPtmAiEA6166BBIHk7pjWTluHs0OTEEAmflH2NsIewLR
tFS/078=
-----END CERTIFICATE-----
`,
}));

vi.mock("../config/index.js", () => ({
  featureEnabled: (
    environment: { features?: Record<string, boolean> },
    flag: string,
  ) => environment.features?.[flag] === true,
  PLACEHOLDER_RECIPIENT: "AGE-RECIPIENT-MUST-BE-CONFIGURED",
  isAgeRecipient: (value: string) =>
    /^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(value),
}));

vi.mock("../testing/index.js", () => {
  const base64 = (value: string) => Buffer.from(value).toString("base64");
  return {
    CERT_NAMES: ["*.example.test", "example.test"],
    CERT_END_DATE: "2036-12-14T21:40:58.000Z",
    kubectlList: (items: unknown[]) => JSON.stringify({ kind: "List", items }),
    tlsSecret: (name: string) => ({
      metadata: {
        name,
        namespace: "kore-system",
        annotations: {
          "cert-manager.io/issuer-name": "letsencrypt-production",
          "cert-manager.io/issuer-kind": "ClusterIssuer",
          "cert-manager.io/issuer-group": "cert-manager.io",
        },
      },
      type: "kubernetes.io/tls",
      data: {
        "tls.crt": base64(fixtures.certPem),
        "tls.key": base64("FAKE-KEY-FIXTURE-NOT-A-REAL-KEY"),
      },
    }),
  };
});

const NOW = new Date("2026-12-17T04:05:06.000Z");
const OBJECT =
  "nonprod/certificate-capture/kore-platform-wildcard-tls/2026-12-17T04-05-06Z.json.age";
const VPS_RECIPIENT = `age1${"q".repeat(58)}`;
const RECOVERY_RECIPIENT = `age1${"p".repeat(58)}`;
const PROD_RECIPIENT = `age1${"s".repeat(58)}`;
const RULE_RECIPIENTS = [VPS_RECIPIENT, RECOVERY_RECIPIENT];
const OTHER_REAL_DATA_RULES = [[PROD_RECIPIENT, RECOVERY_RECIPIENT]];
const CIPHERTEXT = "AGE-ENCRYPTED-SECRET";
const SECRET_JSON = JSON.stringify(tlsSecret("kore-platform-wildcard-tls"));

interface CaptureRule {
  recipients?: readonly string[];
  otherRealDataRules?: readonly (readonly string[])[];
}

function captureWith(
  features: Record<string, boolean>,
  rule: CaptureRule = {},
) {
  const put = vi.fn<ObjectStore["put"]>(async () => {});
  const encrypt = vi.fn<CertificateCaptureOptions["encrypt"]>(
    async () => CIPHERTEXT,
  );
  const options: CertificateCaptureOptions = {
    environment: { name: "nonprod", features },
    recipients: rule.recipients ?? RULE_RECIPIENTS,
    otherRealDataRules: rule.otherRealDataRules ?? OTHER_REAL_DATA_RULES,
    store: { put, list: vi.fn(async () => []) },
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

test("refuses a creation rule that does not list exactly two recipients, names the rule, and encrypts nothing", async () => {
  const cases: string[][] = [
    [RECOVERY_RECIPIENT],
    [VPS_RECIPIENT, RECOVERY_RECIPIENT, `age1${"r".repeat(58)}`],
  ];
  for (const recipients of cases) {
    const { options, put, encrypt } = captureWith(
      { "certificate-capture": true },
      { recipients },
    );
    await expect(
      captureCertificateSecret(options, {
        name: "kore-platform-wildcard-tls",
        json: SECRET_JSON,
      }),
    ).rejects.toThrow(
      `the creation rule for infra/environments/nonprod/ in .sops.yaml must list exactly two recipients, the environment recipient first and the owner recovery recipient second, but it lists ${recipients.length}; the certificate capture encrypts nothing until the rule is fixed`,
    );
    expect(encrypt).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  }
});

test("refuses a reordered creation rule whose first entry another real-data environment lists, and encrypts nothing", async () => {
  const reordered = [RECOVERY_RECIPIENT, VPS_RECIPIENT];
  const { options, put, encrypt } = captureWith(
    { "certificate-capture": true },
    { recipients: reordered },
  );
  await expect(
    captureCertificateSecret(options, {
      name: "kore-platform-wildcard-tls",
      json: SECRET_JSON,
    }),
  ).rejects.toThrow(
    "the creation rule for infra/environments/nonprod/ in .sops.yaml lists its first recipient in another real-data environment's creation rule, so that entry is not this environment's own recipient; put this environment's own recipient first and the owner recovery recipient second, then retry; the certificate capture encrypts nothing until the rule is fixed",
  );
  expect(encrypt).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

test("refuses a second entry that no other real-data environment lists, and encrypts nothing", async () => {
  const cases: (readonly (readonly string[])[])[] = [
    [],
    [[PROD_RECIPIENT, `age1${"t".repeat(58)}`]],
  ];
  for (const otherRealDataRules of cases) {
    const { options, put, encrypt } = captureWith(
      { "certificate-capture": true },
      { otherRealDataRules },
    );
    await expect(
      captureCertificateSecret(options, {
        name: "kore-platform-wildcard-tls",
        json: SECRET_JSON,
      }),
    ).rejects.toThrow(
      "the creation rule for infra/environments/nonprod/ in .sops.yaml lists its second recipient in no other real-data environment's creation rule, so that entry is not the owner recovery recipient; add the owner recovery recipient as the second entry of this rule and of another real-data environment's rule, then retry; the certificate capture encrypts nothing until the rule is fixed",
    );
    expect(encrypt).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  }
});
