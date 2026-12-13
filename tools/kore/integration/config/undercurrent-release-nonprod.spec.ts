import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { checkAppRecords } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const repository = new URL("../../../../", import.meta.url);
const releasePath =
  "infra/environments/nonprod/services/undercurrent.release.json";

test("the nonprod release file of undercurrent exists and carries a digest and an attestation for the frontend and the bff", async () => {
  const release = JSON.parse(
    await readFile(new URL(releasePath, repository), "utf8"),
  ) as {
    metadata: { name: string };
    spec: {
      components: Record<string, { digest: string; attestation: string }>;
    };
  };
  expect(release.metadata.name).toBe("undercurrent");
  expect(Object.keys(release.spec.components).sort()).toEqual([
    "bff",
    "frontend",
  ]);
  for (const component of Object.values(release.spec.components)) {
    expect(component.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(component.attestation).toMatch(
      /^ghcr\.io\/corekraft\/undercurrent\/(frontend|bff)@sha256:[0-9a-f]{64}$/,
    );
  }
});

test("the release files of nonprod pass the ServiceRelease schema, with no errors and no warnings", async () => {
  expect(
    await checkAppRecords({
      root: fileURLToPath(repository),
      environment: "nonprod",
      runner: new ProcessRunner(),
      yqVersion: "4.54.2",
      helmVersion: "4.3.1",
    }),
  ).toEqual({ errors: [], warnings: [] });
});
