import { X509Certificate } from "node:crypto";
import { featureEnabled, type Environment } from "../config/index.js";
import { backupStamp } from "./backup-layout.js";
import { backupRecipients } from "./backup-recipients.js";
import type { ObjectStore } from "./backup-s3.js";

export const certificateCaptureFlag = "certificate-capture";
export const CERTIFICATE_CAPTURE_PREFIX = "certificate-capture";
export const ACME_ACCOUNT_KEY_SECRETS: readonly string[] = [
  "letsencrypt-staging-account-key",
  "letsencrypt-production-account-key",
];

const TLS_TYPE = "kubernetes.io/tls";
const ISSUER_NAME = "cert-manager.io/issuer-name";
const ISSUER_KIND = "cert-manager.io/issuer-kind";
const ISSUER_GROUP = "cert-manager.io/issuer-group";

export interface CertificateSecretRow {
  name: string;
  issuer: { name: string; kind: string; group: string };
  names: string[];
  endDate: string;
}

export interface SkippedSecret {
  name: string;
  reason: string;
}

export interface CertificateSecretList {
  captured: CertificateSecretRow[];
  skipped: SkippedSecret[];
}

interface KubeSecret {
  metadata: { name: string; annotations?: Record<string, string> };
  type?: string;
  data?: Record<string, string>;
}

export function certificateCaptureObject(
  environment: string,
  secret: string,
  stamp: string,
): string {
  return `${environment}/${CERTIFICATE_CAPTURE_PREFIX}/${secret}/${stamp}.json.age`;
}

export function assertCertificateCaptureEnabled(
  environment: Pick<Environment, "name" | "features">,
): void {
  if (!featureEnabled(environment, certificateCaptureFlag)) {
    throw new Error(
      `${certificateCaptureFlag} is off in ${environment.name}; the certificate capture writes only where that flag is on, so nothing was read, encrypted or stored; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
}

function dnsNames(certificate: X509Certificate): string[] {
  return (certificate.subjectAltName ?? "")
    .split(", ")
    .filter((entry) => entry.startsWith("DNS:"))
    .map((entry) => entry.slice("DNS:".length));
}

function certificateOf(secret: KubeSecret): X509Certificate {
  try {
    return new X509Certificate(
      Buffer.from(secret.data?.["tls.crt"] ?? "", "base64"),
    );
  } catch (error) {
    throw new Error(
      `Secret ${secret.metadata.name} has no readable tls.crt certificate, so its names and end date cannot be shown: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function isKubeSecret(value: unknown): value is KubeSecret {
  return (
    typeof value === "object" &&
    value !== null &&
    "metadata" in value &&
    typeof value.metadata === "object" &&
    value.metadata !== null &&
    "name" in value.metadata &&
    typeof value.metadata.name === "string"
  );
}

function kubeSecretItems(list: string): KubeSecret[] {
  const parsed: unknown = JSON.parse(list);
  const items =
    typeof parsed === "object" && parsed !== null && "items" in parsed
      ? parsed.items
      : undefined;
  if (!Array.isArray(items) || !items.every(isKubeSecret)) {
    throw new Error(
      "the kubectl output is not a Secret list, so no Secret can be listed; run kubectl get secrets -o json and read its output",
    );
  }
  return items;
}

export function certificateSecrets(list: string): CertificateSecretList {
  const captured: CertificateSecretRow[] = [];
  const skipped: SkippedSecret[] = [];
  for (const secret of kubeSecretItems(list)) {
    const name = secret.metadata.name;
    if (ACME_ACCOUNT_KEY_SECRETS.includes(name)) {
      skipped.push({
        name,
        reason:
          "the ACME account key is never captured: a new account costs no certificate order, and the key stays out of the store",
      });
      continue;
    }
    const annotations = secret.metadata.annotations ?? {};
    if (secret.type !== TLS_TYPE || annotations[ISSUER_NAME] === undefined) {
      continue;
    }
    const certificate = certificateOf(secret);
    captured.push({
      name,
      issuer: {
        name: annotations[ISSUER_NAME],
        kind: annotations[ISSUER_KIND] ?? "",
        group: annotations[ISSUER_GROUP] ?? "",
      },
      names: dnsNames(certificate),
      endDate: new Date(certificate.validTo).toISOString(),
    });
  }
  return { captured, skipped };
}

export interface CertificateCaptureOptions {
  environment: Pick<Environment, "name" | "features">;
  recipients: readonly string[];
  otherRealDataRules: readonly (readonly string[])[];
  store: ObjectStore;
  encrypt: (
    recipients: readonly string[],
    plaintext: string,
  ) => Promise<string>;
  now: () => Date;
}

interface CreationRule {
  environment: string;
  recipients: readonly string[];
}

function recoveryRecipientOf(
  rule: CreationRule,
  otherRealDataRules: readonly (readonly string[])[],
): string {
  const { environment, recipients } = rule;
  const named = `the creation rule for infra/environments/${environment}/ in .sops.yaml`;
  const encryptsNothing =
    "the certificate capture encrypts nothing until the rule is fixed";
  const [own, recovery] = recipients;
  if (recipients.length !== 2 || own === undefined || recovery === undefined) {
    throw new Error(
      `${named} must list exactly two recipients, the environment recipient first and the owner recovery recipient second, but it lists ${recipients.length}; ${encryptsNothing}`,
    );
  }
  const listedElsewhere = (entry: string): boolean =>
    otherRealDataRules.some((listed) => listed.includes(entry));
  if (listedElsewhere(own)) {
    throw new Error(
      `${named} lists its first recipient in another real-data environment's creation rule, so that entry is not this environment's own recipient; put this environment's own recipient first and the owner recovery recipient second, then retry; ${encryptsNothing}`,
    );
  }
  if (!listedElsewhere(recovery)) {
    throw new Error(
      `${named} lists its second recipient in no other real-data environment's creation rule, so that entry is not the owner recovery recipient; add the owner recovery recipient as the second entry of this rule and of another real-data environment's rule, then retry; ${encryptsNothing}`,
    );
  }
  backupRecipients({ canary: false, recipients });
  return recovery;
}

export async function captureCertificateSecret(
  options: CertificateCaptureOptions,
  secret: { name: string; json: string },
): Promise<string> {
  const { environment, recipients, otherRealDataRules, store, encrypt, now } =
    options;
  assertCertificateCaptureEnabled(environment);
  const object = certificateCaptureObject(
    environment.name,
    secret.name,
    backupStamp(now()),
  );
  const recovery = recoveryRecipientOf(
    { environment: environment.name, recipients },
    otherRealDataRules,
  );
  const ciphertext = await encrypt([recovery], secret.json);
  await store.put(object, Buffer.from(ciphertext), "application/octet-stream");
  return object;
}
