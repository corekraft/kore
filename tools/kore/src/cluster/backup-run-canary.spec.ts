import { expect, test, vi } from "vitest";
import { canaryClaim, canaryDrillRecipient } from "../config/index.js";
import { parseBatchDatabases } from "./backup-run.js";

vi.mock("./backup-freshness-api.js");
vi.mock("./backup-freshness.js");
vi.mock("./backup-layout.js");
vi.mock("./backup-manifest.js");
vi.mock("./backup-recipients.js");

const listed = (entries: readonly unknown[]) => JSON.stringify(entries);

const LEADS = {
  namespace: "leads--vps",
  cluster: "leads-db",
  postgresDatabase: "app",
  host: "leads-db-dump.leads--vps.svc",
  user: "app_backup",
};
const CANARY = {
  namespace: canaryClaim.namespace,
  cluster: canaryClaim.name,
  postgresDatabase: "app",
  host: `${canaryClaim.name}-dump.${canaryClaim.namespace}.svc`,
  user: "app_backup",
  drillRecipient: canaryDrillRecipient,
};

test("an entry that names the drill-only recipient keeps it when the list is parsed, and an entry that names none has none", () => {
  expect(parseBatchDatabases(listed([CANARY, LEADS]))).toEqual([CANARY, LEADS]);
  expect(
    parseBatchDatabases(listed([LEADS]))[0]?.drillRecipient,
  ).toBeUndefined();
});

test("an entry whose drill-only recipient is empty or not text is refused by its index, before any database is dumped", () => {
  expect(() =>
    parseBatchDatabases(listed([LEADS, { ...CANARY, drillRecipient: "" }])),
  ).toThrow(
    "--databases entry 1 names a drillRecipient that is not a non-empty text",
  );
  expect(() =>
    parseBatchDatabases(listed([{ ...CANARY, drillRecipient: 7 }])),
  ).toThrow(
    "--databases entry 0 names a drillRecipient that is not a non-empty text",
  );
});
