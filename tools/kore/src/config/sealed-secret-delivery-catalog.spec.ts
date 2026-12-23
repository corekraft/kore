import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { appliedFlags, flagEntry, requiredFlags } from "./flag-manifest.js";
import { parseRecord } from "./yaml-record.js";
import type { FlagManifest } from "./types.js";

const repository = new URL("../../../../", import.meta.url);
const flag = "sealed-secret-delivery";
const sealedEnvironments = ["nonprod", "prod"];
const sealedNamespaces = ["cert-manager", "kore-backup"];

async function readRepositoryFile(path: string): Promise<unknown> {
  const text = readFileSync(new URL(path, repository), "utf8");
  return parseRecord(path, text);
}

async function loadManifest(): Promise<FlagManifest> {
  return (await readRepositoryFile("infra/catalog/flags.yaml")) as FlagManifest;
}

type Overlay = {
  features?: Record<string, unknown>;
  sealedSecretDelivery?: { namespaces?: unknown };
};

async function loadOverlay(environment: string): Promise<Overlay> {
  return (await readRepositoryFile(
    `infra/environments/${environment}/environment.yaml`,
  )) as Overlay;
}

describe("the sealed-secret-delivery flag in the flag catalog", () => {
  test("applies to nonprod and prod, and to no other overlay", async () => {
    const manifest = await loadManifest();

    expect(flagEntry(manifest, flag)?.applies).toEqual(sealedEnvironments);
    expect(appliedFlags(manifest, "nonprod")).toContain(flag);
    expect(appliedFlags(manifest, "prod")).toContain(flag);
    expect(appliedFlags(manifest, "local")).not.toContain(flag);
    expect(appliedFlags(manifest, "vps")).not.toContain(flag);
    expect(appliedFlags(manifest, "managed-example")).not.toContain(flag);
  });

  test("requires platform-argocd-delivery and sealed-secrets, in that order", async () => {
    const manifest = await loadManifest();

    expect(requiredFlags(manifest, flag)).toEqual([
      "platform-argocd-delivery",
      "sealed-secrets",
    ]);
  });
});

describe("the sealed-secret-delivery flag in each sealed overlay", () => {
  test.each(sealedEnvironments)(
    "is off in the %s overlay",
    async (environment) => {
      const overlay = await loadOverlay(environment);

      expect(overlay.features?.[flag]).toBe(false);
    },
  );

  test.each(sealedEnvironments)(
    "the %s overlay lists exactly cert-manager and kore-backup as sealed namespaces",
    async (environment) => {
      const overlay = await loadOverlay(environment);

      expect(overlay.sealedSecretDelivery?.namespaces).toEqual(
        sealedNamespaces,
      );
    },
  );
});

describe("the sealed folder of each sealed overlay", () => {
  test.each(sealedEnvironments)(
    "the %s sealed folder exists and holds its placeholder file",
    (environment) => {
      const folder = new URL(
        `infra/environments/${environment}/sealed/`,
        repository,
      );

      expect(existsSync(folder)).toBe(true);
      expect(statSync(folder).isDirectory()).toBe(true);
      expect(readdirSync(folder)).toContain(".gitkeep");
    },
  );
});
