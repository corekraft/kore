import { expect, test } from "vitest";
import { backupCopyDocuments } from "../../src/security/index.js";
import {
  assertCopyDocuments,
  copyFacts,
  renderPlatformConfig,
  renderWithCopyArgument,
  renderWithoutCopyArgument,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const oneCopyDocument = [
  {
    apiVersion: "v1",
    kind: "ServiceAccount",
    metadata: { name: "kore-backup-copy", namespace: "kore-backup" },
  },
];

test("with database-backups off the render holds no copy document, and a render handed copy documents is byte-identical to one without them", async () => {
  const off = await vpsRepository(false, copyFacts);
  const withoutCopy = renderPlatformConfig(off);
  expect(withoutCopy).not.toMatch(/kore-backup-copy/);
  expect(renderWithCopyArgument(off, oneCopyDocument)).toBe(withoutCopy);
});

test("with database-backups on and no copy documents handed in, the render refuses, naming the field and the fix", async () => {
  const on = await vpsRepository(true, copyFacts);
  expect(() => renderWithoutCopyArgument(on)).toThrow(
    /backupCopyDocuments must be handed in by kore while database-backups is on/,
  );
});

test("with database-backups on and platform-portal off, the render holds the stub's documents for each service's backed-up database, and keycloak-db appears nowhere: no copy, no dump host, since that cluster does not exist there", async () => {
  const on = await vpsRepository(true, copyFacts);
  const rendered = renderPlatformConfig(on);
  expect(rendered).toMatch(/kind: CronJob/);
  expect(rendered).not.toMatch(/keycloak-db/);
  const expected = backupCopyDocuments(on.environment, [
    { database: "leads-db", claimNamespace: "leads--vps" },
    { database: "shop-db", claimNamespace: "shop--vps" },
    { database: "canary-db", claimNamespace: "backup-canary" },
  ]);
  assertCopyDocuments(rendered, expected);
});

test("with database-backups and platform-portal on, the render also holds the stub's documents for the platform-owned keycloak-db in its keycloak namespace and canary-db in backup-canary", async () => {
  const on = await vpsRepository(true, copyFacts, true);
  const expected = backupCopyDocuments(on.environment, [
    { database: "leads-db", claimNamespace: "leads--vps" },
    { database: "shop-db", claimNamespace: "shop--vps" },
    { database: "keycloak-db", claimNamespace: "keycloak" },
    { database: "canary-db", claimNamespace: "backup-canary" },
  ]);
  assertCopyDocuments(renderPlatformConfig(on), expected);
});
