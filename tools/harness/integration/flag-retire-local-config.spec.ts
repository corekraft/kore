import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseManifest } from "../src/flag/index.js";

const ROOT = new URL("../../../", import.meta.url);
const FLAG = "flag-retire-local";

const readRepo = (path: string): string =>
  readFileSync(new URL(path, ROOT), "utf8");

describe("the flag-retire-local flag in the repository", () => {
  it("is declared in the flag catalog as a harness flag that applies to local", () => {
    const entry = parseManifest(readRepo("infra/catalog/flags.yaml")).find(
      (candidate) => candidate.name === FLAG,
    );

    expect(entry?.kind).toBe("harness");
    expect(entry?.applies).toEqual(["local"]);
  });

  it("is off in the local overlay, so the new retirement rule waits for it", () => {
    const overlay = JSON.parse(
      readRepo("infra/environments/local/environment.yaml"),
    ) as { features: Record<string, boolean> };

    expect(overlay.features[FLAG]).toBe(false);
  });
});
