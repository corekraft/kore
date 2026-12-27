import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { appliedFlags, flagEntry } from "./flag-manifest.js";
import { parseRecord } from "./yaml-record.js";
import type { FlagManifest } from "./types.js";

const repository = new URL("../../../../", import.meta.url);
const flag = "openbao-snapshots";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

async function readRepositoryFile(path: string): Promise<unknown> {
  const text = readFileSync(new URL(path, repository), "utf8");
  return parseRecord(path, text);
}

async function loadManifest(): Promise<FlagManifest> {
  return (await readRepositoryFile("infra/catalog/flags.yaml")) as FlagManifest;
}

describe("the openbao-snapshots flag in the flag catalog", () => {
  test("applies to nonprod, so the snapshot job applies there too", async () => {
    const manifest = await loadManifest();

    expect(flagEntry(manifest, flag)?.applies).toContain("nonprod");
    expect(appliedFlags(manifest, "nonprod")).toContain(flag);
  });

  test("still applies to vps, and stays not applicable to local and managed-example", async () => {
    const manifest = await loadManifest();

    expect(appliedFlags(manifest, "vps")).toContain(flag);
    expect(appliedFlags(manifest, "local")).not.toContain(flag);
    expect(appliedFlags(manifest, "managed-example")).not.toContain(flag);
    expect(flagEntry(manifest, flag)?.notApplicable).toEqual([
      "local",
      "managed-example",
    ]);
  });
});

describe("the openbao-snapshots flag in each overlay", () => {
  test.each(overlays)(
    "the %s overlay does not turn the flag on",
    async (environment) => {
      const overlay = (await readRepositoryFile(
        `infra/environments/${environment}/environment.yaml`,
      )) as { features?: Record<string, unknown> };

      expect(overlay.features?.[flag]).not.toBe(true);
    },
  );
});
