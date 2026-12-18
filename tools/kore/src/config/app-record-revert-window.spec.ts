import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { releaseFileErrors } from "./app-record-rules.js";
import type { SchemaNode } from "./schema-subset.js";

const file = "infra/environments/nonprod/services/leads.release.json";
const digest = `sha256:${"a".repeat(64)}`;
const commit = "b".repeat(40);

const releaseSchema = JSON.parse(
  readFileSync(
    new URL(
      "../../../../infra/catalog/schemas/service-release.schema.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as SchemaNode;

function release(extra: Record<string, unknown>) {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "leads" },
    spec: {
      commit,
      components: {
        frontend: {
          digest,
          attestation: `ghcr.io/corekraft/leads/frontend@sha256:${"c".repeat(64)}`,
        },
      },
      ...extra,
    },
  };
}

function releaseErrors(manifest: unknown) {
  return releaseFileErrors({ file, stem: "leads", manifest, releaseSchema });
}

test("the release schema accepts a release file that names no revert window", () => {
  expect(releaseErrors(release({}))).toEqual([]);
});

test("the release schema accepts a release file that raises its revert window to 30 minutes", () => {
  expect(releaseErrors(release({ revertWindowMinutes: 30 }))).toEqual([]);
});

test("the release schema accepts a release file whose revert window is exactly 15 minutes", () => {
  expect(releaseErrors(release({ revertWindowMinutes: 15 }))).toEqual([]);
});

test("the release schema declares the revert window as an integer with a minimum of 15 minutes", () => {
  const declared = releaseSchema.properties?.spec?.properties
    ?.revertWindowMinutes as SchemaNode | undefined;
  expect(declared).toMatchObject({ type: "integer", minimum: 15 });
});

test("the release schema refuses a release file whose revert window is not an integer, naming spec.revertWindowMinutes", () => {
  expect(releaseErrors(release({ revertWindowMinutes: 20.5 }))).toEqual([
    expect.stringContaining("spec.revertWindowMinutes"),
  ]);
});
