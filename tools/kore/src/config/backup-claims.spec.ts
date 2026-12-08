import { beforeEach, expect, test, vi } from "vitest";
import { platformOwnedClaims } from "./backup-claims.js";
import type { Environment } from "./types.js";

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

const portalOn = { features: { "platform-portal": true } } as Pick<
  Environment,
  "features"
>;
const portalOff = { features: { "platform-portal": false } } as Pick<
  Environment,
  "features"
>;

test("with platform-portal on, a platform-owned database that no service lists is claimed in its own namespace, as keycloak-db is in keycloak", () => {
  expect(platformOwnedClaims(portalOn, [])).toEqual([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]);
});

test("with platform-portal off, no platform-owned database is claimed, so no namespace, copy or dump host names keycloak-db", () => {
  expect(platformOwnedClaims(portalOff, [])).toEqual([]);
});

test("with platform-portal off and no features at all, no platform-owned database is claimed", () => {
  expect(platformOwnedClaims({}, [])).toEqual([]);
});

test("a service that lists a platform-owned database is refused by name, with platform-portal on or off, so the platform claim is never dropped without an error", () => {
  expect(() => platformOwnedClaims(portalOn, ["keycloak-db"])).toThrow(
    "service lists platform-owned database keycloak-db",
  );
  expect(() => platformOwnedClaims(portalOff, ["keycloak-db"])).toThrow(
    "service lists platform-owned database keycloak-db",
  );
});

test("with platform-portal on, a platform-owned database with no namespace in the table is refused by name, since its copy cannot be placed", () => {
  platform.databases = ["mystery-db"];
  expect(() => platformOwnedClaims(portalOn, [])).toThrow(
    "platform-owned database mystery-db has no claim namespace in the backup job's table, so its copy cannot be placed: name its service and namespace in config/backup-claims.ts",
  );
});
