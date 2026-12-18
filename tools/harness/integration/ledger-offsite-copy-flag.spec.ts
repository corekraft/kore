import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const INFRA = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../infra",
);
const CATALOG = join(INFRA, "catalog/flags.yaml");
const ENVIRONMENTS = ["local", "vps", "managed-example", "nonprod", "prod"];
const overlayOf = (environment: string): string =>
  join(INFRA, "environments", environment, "environment.yaml");

describe("the ledger-offsite-copy flag gates the stage-ledger copy and is off in every overlay", () => {
  it("is declared in the flag catalogue as a feature that applies to every environment", () => {
    const catalog = readFileSync(CATALOG, "utf8");

    expect(catalog).toMatch(
      /"name": "ledger-offsite-copy",\n\s+"kind": "feature",\n\s+"applies": \["local", "vps", "managed-example", "nonprod", "prod"\]/,
    );
  });

  it.each(ENVIRONMENTS)(
    "is declared false in the %s overlay, so the copy stays off",
    (environment) => {
      const overlay = readFileSync(overlayOf(environment), "utf8");

      expect(overlay).toMatch(/^ {6}"ledger-offsite-copy": false,$/m);
      expect(overlay).not.toMatch(/"ledger-offsite-copy": true/);
    },
  );
});
