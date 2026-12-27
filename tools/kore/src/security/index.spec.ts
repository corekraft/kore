import { expect, test, vi } from "vitest";
import * as security from "./index.js";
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
import { openBaoSecretStore } from "./secrets-openbao-store.js";
import { CheckAndSetRefused, TOKEN_SERVICE } from "./secrets-token-request.js";

vi.mock("./local-ca-trust.js");
vi.mock("./secrets.js");
vi.mock("./smtp-secret.js");
vi.mock("./trust.js");
vi.mock("./cloudflare-token.js");

test("the security barrel exposes exactly the local secret sync, local trust, local CA distribution and local CA read entry points, the SMTP credential entry points, the Cloudflare token entry points, the backup copy stub, the OpenBao secret store, and the token request names", () => {
  expect(Object.keys(security).sort()).toEqual([
    "CheckAndSetRefused",
    "TOKEN_SERVICE",
    "absentLedgerCopyCredential",
    "activeTokenConsumers",
    "applyBackupCredential",
    "applyCloudflareTokens",
    "applySmtpCredentials",
    "assertNoValueInLogLine",
    "backupCopyDocuments",
    "backupWriteCredentials",
    "cloudflareTokenChecksumAnnotation",
    "cloudflareTokenSecretName",
    "ensureGatewayNamespace",
    "ensureLocalCaTrust",
    "handleSecretsRequest",
    "installLocalTrust",
    "ledgerCopyCredentials",
    "loadLocalCa",
    "openBaoSecretStore",
    "parseSmtpCredentials",
    "removeLocalTrustArtifacts",
    "syncLocalSecrets",
    "trustIssuer",
    "writeBackupWriteCredential",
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
  expect(security.openBaoSecretStore).toBe(openBaoSecretStore);
  expect(security.CheckAndSetRefused).toBe(CheckAndSetRefused);
  expect(security.TOKEN_SERVICE).toBe(TOKEN_SERVICE);
});
