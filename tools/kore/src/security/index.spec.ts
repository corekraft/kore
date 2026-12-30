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
import { madeUpChartValues } from "./secrets-made-up-chart-values.js";

vi.mock("./local-ca-trust.js");
vi.mock("./secrets.js");
vi.mock("./smtp-secret.js");
vi.mock("./trust.js");
vi.mock("./cloudflare-token.js");

test("the security barrel exposes exactly the entry points that this spec lists", () => {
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
    "closeBootstrapLogin",
    "cloudflareTokenChecksumAnnotation",
    "cloudflareTokenSecretName",
    "ensureGatewayNamespace",
    "ensureLocalCaTrust",
    "handleSecretsRequest",
    "installLocalTrust",
    "keycloakTokenVerifier",
    "ledgerCopyCredentials",
    "loadLocalCa",
    "madeUpChartValues",
    "openBaoSecretStore",
    "openBootstrapLogin",
    "openBootstrapNotice",
    "parseSmtpCredentials",
    "pauseBootstrapLogin",
    "removeLocalTrustArtifacts",
    "secretsServerSettings",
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
  expect(security.madeUpChartValues).toBe(madeUpChartValues);
  expect(security.syncLocalSecrets).toBe(syncLocalSecrets);
  expect(security.ensureGatewayNamespace).toBe(ensureGatewayNamespace);
  expect(security.installLocalTrust).toBe(installLocalTrust);
  expect(security.removeLocalTrustArtifacts).toBe(removeLocalTrustArtifacts);
  expect(security.trustIssuer).toBe(trustIssuer);
  expect(security.openBaoSecretStore).toBe(openBaoSecretStore);
  expect(security.CheckAndSetRefused).toBe(CheckAndSetRefused);
  expect(security.TOKEN_SERVICE).toBe(TOKEN_SERVICE);
});
