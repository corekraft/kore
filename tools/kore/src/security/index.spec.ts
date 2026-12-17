import { expect, test, vi } from "vitest";
import * as security from "./index.js";
import {
  assertCurrentCertificate,
  controllerCertificatePath,
} from "./app-secret-certificate.js";
import { syncLocalSecrets } from "./secrets.js";
import { applySmtpCredentials, parseSmtpCredentials } from "./smtp-secret.js";
import { ensureLocalCaTrust, loadLocalCa } from "./local-ca-trust.js";
import {
  ensureGatewayNamespace,
  installLocalTrust,
  removeLocalTrustArtifacts,
  trustIssuer,
} from "./trust.js";
import {
  activeTokenConsumers,
  applyCloudflareTokens,
  cloudflareTokenSecretName,
} from "./cloudflare-token.js";

vi.mock("./local-ca-trust.js");
vi.mock("./secrets.js");
vi.mock("./smtp-secret.js");
vi.mock("./trust.js");
vi.mock("./cloudflare-token.js");
vi.mock("./app-secret-certificate.js");

test("the security barrel exposes exactly the local secret sync, local trust, local CA distribution and local CA read entry points, the SMTP credential entry points, the Cloudflare token entry points, and the backup copy stub, and the controller certificate check", () => {
  expect(Object.keys(security).sort()).toEqual([
    "activeTokenConsumers",
    "applyBackupCredential",
    "applyCloudflareTokens",
    "applySmtpCredentials",
    "assertCurrentCertificate",
    "backupCopyDocuments",
    "backupWriteCredentials",
    "cloudflareTokenChecksumAnnotation",
    "cloudflareTokenSecretName",
    "controllerCertificatePath",
    "ensureGatewayNamespace",
    "ensureLocalCaTrust",
    "installLocalTrust",
    "loadLocalCa",
    "parseSmtpCredentials",
    "removeLocalTrustArtifacts",
    "syncLocalSecrets",
    "trustIssuer",
    "writeAppSecret",
  ]);
  expect(security.activeTokenConsumers).toBe(activeTokenConsumers);
  expect(security.applyCloudflareTokens).toBe(applyCloudflareTokens);
  expect(security.cloudflareTokenSecretName).toBe(cloudflareTokenSecretName);
  expect(security.applySmtpCredentials).toBe(applySmtpCredentials);
  expect(security.parseSmtpCredentials).toBe(parseSmtpCredentials);
  expect(security.ensureLocalCaTrust).toBe(ensureLocalCaTrust);
  expect(security.loadLocalCa).toBe(loadLocalCa);
  expect(security.syncLocalSecrets).toBe(syncLocalSecrets);
  expect(security.ensureGatewayNamespace).toBe(ensureGatewayNamespace);
  expect(security.installLocalTrust).toBe(installLocalTrust);
  expect(security.removeLocalTrustArtifacts).toBe(removeLocalTrustArtifacts);
  expect(security.trustIssuer).toBe(trustIssuer);
  expect(security.assertCurrentCertificate).toBe(assertCurrentCertificate);
  expect(security.controllerCertificatePath).toBe(controllerCertificatePath);
});
