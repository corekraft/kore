import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseManifest } from "./manifest.js";

const readRepoFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const FLAG = "runtime-proof-checks";

describe("the runtime-proof-checks flag declaration", () => {
  it("declares the flag in the catalog as a harness flag that applies to local", () => {
    const entry = parseManifest(readRepoFile("infra/catalog/flags.yaml")).find(
      (candidate) => candidate.name === FLAG,
    );
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("harness");
    expect(entry?.applies).toEqual(["local"]);
  });

  it("keeps the flag off in the local overlay", () => {
    const overlay = JSON.parse(
      readRepoFile("infra/environments/local/environment.yaml"),
    ) as {
      features: Record<string, unknown>;
    };
    expect(overlay.features[FLAG]).toBe(false);
  });
});
