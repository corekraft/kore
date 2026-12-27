import { beforeEach, expect, test, vi } from "vitest";
import { platformOwnedClaims } from "./backup-claims.js";
import { enabledComponents } from "./features.js";
import type { Catalog, Component, Environment, Repository } from "./types.js";

const platform: { databases: string[] } = vi.hoisted(() => ({
  databases: ["keycloak-db"],
}));

vi.mock("./database-backup.js", () => ({
  get platformOwnedDatabases() {
    return platform.databases;
  },
}));

vi.mock("./features.js", () => ({
  enabledComponents: vi.fn(),
}));

beforeEach(() => {
  platform.databases = ["keycloak-db"];
  vi.mocked(enabledComponents).mockReset();
});

const keycloak = { name: "kore-platform-keycloak" } as Component;

function repository(
  components: Component[],
  features: Record<string, boolean> = { "platform-portal": true },
): Pick<Repository, "catalog" | "environment"> {
  return {
    catalog: { components } as Catalog,
    environment: { name: "local", features } as Environment,
  };
}

test("keycloak-db is claimed in its own namespace, as keycloak, while the repository enables kore-platform-keycloak", () => {
  vi.mocked(enabledComponents).mockReturnValue([keycloak]);
  expect(platformOwnedClaims(repository([keycloak]), [])).toEqual([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]);
});

test("keycloak-db is not claimed while the repository does not enable kore-platform-keycloak, even with platform-portal on, so the claim follows the component's delivery and not the flag itself", () => {
  vi.mocked(enabledComponents).mockReturnValue([]);
  expect(
    platformOwnedClaims(
      repository([keycloak], { "platform-portal": true }),
      [],
    ),
  ).toEqual([]);
});

test("a catalog with no kore-platform-keycloak component refuses the claim by name, so a renamed component cannot drop keycloak-db from the backup silently", () => {
  vi.mocked(enabledComponents).mockReturnValue([]);
  expect(() => platformOwnedClaims(repository([]), [])).toThrow(
    "platform-owned database keycloak-db is claimed by kore-platform-keycloak, which the component catalog does not declare",
  );
});

test("a service that lists a platform-owned database is refused by name, whether or not the component is enabled, so the platform claim is never dropped without an error", () => {
  vi.mocked(enabledComponents).mockReturnValue([keycloak]);
  expect(() =>
    platformOwnedClaims(repository([keycloak]), ["keycloak-db"]),
  ).toThrow("service lists platform-owned database keycloak-db");
  vi.mocked(enabledComponents).mockReturnValue([]);
  expect(() =>
    platformOwnedClaims(repository([keycloak]), ["keycloak-db"]),
  ).toThrow("service lists platform-owned database keycloak-db");
});

function isComponent(value: unknown): value is Component {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string"
  );
}

const canaryValue: unknown = { name: "kore-platform-canary" };
if (!isComponent(canaryValue)) {
  throw new Error("the canary fixture must carry a component name");
}
const canary = canaryValue;

test("canary-db is claimed in backup-canary as the canary service, while the repository enables kore-platform-canary", () => {
  platform.databases = ["keycloak-db", "canary-db"];
  vi.mocked(enabledComponents).mockReturnValue([keycloak, canary]);
  expect(platformOwnedClaims(repository([keycloak, canary]), [])).toEqual([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
    { service: "canary", cluster: "canary-db", namespace: "backup-canary" },
  ]);
});

test("canary-db is not claimed while the repository does not enable kore-platform-canary, so with database-backups off the claims are those of before", () => {
  platform.databases = ["keycloak-db", "canary-db"];
  vi.mocked(enabledComponents).mockReturnValue([keycloak]);
  expect(platformOwnedClaims(repository([keycloak, canary]), [])).toEqual([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]);
});

test("a catalog with no kore-platform-canary component refuses the canary claim by name, so it cannot drop out of the backup silently", () => {
  platform.databases = ["canary-db"];
  vi.mocked(enabledComponents).mockReturnValue([]);
  expect(() => platformOwnedClaims(repository([]), [])).toThrow(
    "platform-owned database canary-db is claimed by kore-platform-canary, which the component catalog does not declare",
  );
});

test("a service that lists canary-db is refused by name, so the canary claim is never shadowed by a service", () => {
  platform.databases = ["keycloak-db", "canary-db"];
  vi.mocked(enabledComponents).mockReturnValue([keycloak, canary]);
  expect(() =>
    platformOwnedClaims(repository([keycloak, canary]), ["canary-db"]),
  ).toThrow("service lists platform-owned database canary-db");
});

test("a platform-owned database with no claim in the table is refused by name, since its copy cannot be placed", () => {
  platform.databases = ["mystery-db"];
  vi.mocked(enabledComponents).mockReturnValue([keycloak]);
  expect(() => platformOwnedClaims(repository([keycloak]), [])).toThrow(
    "platform-owned database mystery-db has no claim namespace in the backup job's table, so its copy cannot be placed: name its service and namespace in config/backup-claims.ts",
  );
});
