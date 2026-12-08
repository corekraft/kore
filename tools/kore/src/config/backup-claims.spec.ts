import { beforeEach, expect, test, vi } from "vitest";
import { platformOwnedClaims } from "./backup-claims.js";

const platform: { databases: string[] } = vi.hoisted(() => ({
  databases: ["keycloak-db"],
}));

vi.mock("./database-backup.js", () => ({
  get platformOwnedDatabases() {
    return platform.databases;
  },
}));

beforeEach(() => {
  platform.databases = ["keycloak-db"];
});

test("a platform-owned database that no service lists is claimed in its own namespace, as keycloak-db is in keycloak", () => {
  expect(platformOwnedClaims([])).toEqual([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]);
});

test("a service that lists a platform-owned database is refused by name, so the platform claim is never dropped without an error", () => {
  expect(() => platformOwnedClaims(["keycloak-db"])).toThrow(
    "service lists platform-owned database keycloak-db",
  );
});

test("a platform-owned database with no namespace in the table is refused by name, since its copy cannot be placed", () => {
  platform.databases = ["mystery-db"];
  expect(() => platformOwnedClaims([])).toThrow(
    "platform-owned database mystery-db has no claim namespace in the backup job's table, so its copy cannot be placed: name its service and namespace in config/backup-claims.ts",
  );
});
