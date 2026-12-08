import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { Environment } from "../config/index.js";
import {
  backupCopyDocuments,
  backupCopyFlag,
  type BackedUpDatabase,
} from "./secrets-backup-copy.js";

vi.mock("../config/index.js", () => ({
  backupCopyNamespace: "kore-backup",
  featureEnabled: vi.fn(),
}));

const environment = { name: "vps", features: {} } as unknown as Environment;

const orders: BackedUpDatabase = {
  database: "orders",
  claimNamespace: "orders-app",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("the stub reads the database-backups flag, the one flag its copy is behind", () => {
  expect(backupCopyFlag).toBe("database-backups");
  backupCopyDocuments(environment, [orders]);
  expect(featureEnabled).toHaveBeenCalledWith(environment, "database-backups");
});

test("with database-backups off the stub returns no documents, whatever databases it is given", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(backupCopyDocuments(environment, [orders])).toEqual([]);
  expect(backupCopyDocuments(environment, [])).toEqual([]);
});

test("with database-backups off the stub does not read its databases, so a bad list is never refused", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(backupCopyDocuments(environment, [orders, { ...orders }])).toEqual([]);
});

test("with database-backups on and no databases the stub returns only the copy's ServiceAccount, so the copy reads nothing", () => {
  const documents = backupCopyDocuments(environment, []);
  expect(documents).toHaveLength(1);
  expect(documents[0]).toMatchObject({
    kind: "ServiceAccount",
    metadata: { name: "kore-backup-copy", namespace: "kore-backup" },
  });
});

test("with database-backups on, two databases that share a name are refused, naming the name and the fix", () => {
  expect(() =>
    backupCopyDocuments(environment, [
      orders,
      { database: "orders", claimNamespace: "other-app" },
    ]),
  ).toThrow(
    'two backed-up databases are named "orders"; each database needs its own copy in kore-backup, so rename one (ADR 0155)',
  );
});

test("with database-backups on, a claim namespace of kore-backup is refused, since the copy would read its own destination", () => {
  expect(() =>
    backupCopyDocuments(environment, [
      { database: "orders", claimNamespace: "kore-backup" },
    ]),
  ).toThrow(
    'the database "orders" claims kore-backup, the copy destination; give it its own claim namespace (ADR 0155)',
  );
});

test("the stub returns plain data that survives a JSON round trip, so it can be written as YAML or JSON without loss", () => {
  const documents = backupCopyDocuments(environment, [orders]);
  expect(JSON.parse(JSON.stringify(documents))).toEqual(documents);
});
