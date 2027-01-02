import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseManifest } from "../flag/index.js";

const FLAG = "main-group-run";
const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];

const readRepoFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

describe("the main-group-run flag declaration", () => {
  it("declares the flag in the catalog as a harness flag that applies to local", () => {
    const entry = parseManifest(readRepoFile("infra/catalog/flags.yaml")).find(
      (candidate) => candidate.name === FLAG,
    );
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("harness");
    expect(entry?.applies).toEqual(["local"]);
  });

  it.each(OVERLAYS)(
    "does not turn the flag on in the %s overlay",
    (environment) => {
      const overlay = JSON.parse(
        readRepoFile(`infra/environments/${environment}/environment.yaml`),
      ) as { features: Record<string, unknown> };
      expect(overlay.features[FLAG] ?? false).toBe(false);
    },
  );
});
