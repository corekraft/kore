import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeRepository } from "./cli-support.js";
import {
  otherRealDataRulesOf,
  productionSources,
} from "./commands-secrets-certificate-sources.js";

const RECOVERY = `age1${"p".repeat(58)}`;
const VPS = `age1${"q".repeat(58)}`;
const PROD = `age1${"s".repeat(58)}`;

const SOPS_TEXT = `creation_rules:
  - path_regex: infra/environments/nonprod/secrets/.*\\.enc\\.yaml$
    age: ${VPS},${RECOVERY}
  - path_regex: infra/environments/prod/secrets/.*\\.enc\\.yaml$
    age: ${PROD},${RECOVERY}
  - path_regex: infra/environments/vps/secrets/.*\\.enc\\.yaml$
    age: ${VPS}
`;

test("takes the creation rule of each other real-data environment, and skips the one it captures for", () => {
  expect(otherRealDataRulesOf(SOPS_TEXT, "nonprod")).toEqual([
    [PROD, RECOVERY],
    [VPS],
  ]);
});

test("skips a real-data environment that has no creation rule in .sops.yaml", () => {
  const withoutVps = SOPS_TEXT.split(
    "  - path_regex: infra/environments/vps",
  )[0];
  expect(otherRealDataRulesOf(withoutVps ?? "", "nonprod")).toEqual([
    [PROD, RECOVERY],
  ]);
});

test("refuses an environment with no backup target before it reads .sops.yaml or a credential", async () => {
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  await expect(
    productionSources(fakeRepository({ name: "nonprod" }), runner),
  ).rejects.toThrow("no backup.target is declared for nonprod");
  expect(run).not.toHaveBeenCalled();
});
