import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseManifest } from "./manifest.js";

const readRepoFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const FLAG = "grants-service";
const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];

describe("the grants-service flag declaration", () => {
  it("declares the flag in the catalog as a feature that applies to the five environments and requires app-delivery and golden-path-databases", () => {
    const entry = parseManifest(readRepoFile("infra/catalog/flags.yaml")).find(
      (candidate) => candidate.name === FLAG,
    );
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("feature");
    expect(entry?.applies).toEqual(OVERLAYS);
    expect(entry?.requires).toEqual(["app-delivery", "golden-path-databases"]);
  });

  it.each(OVERLAYS)("keeps the flag off in the %s overlay", (env) => {
    const overlay = JSON.parse(
      readRepoFile(`infra/environments/${env}/environment.yaml`),
    ) as {
      features: Record<string, unknown>;
    };
    expect(overlay.features[FLAG]).toBe(false);
  });
});
