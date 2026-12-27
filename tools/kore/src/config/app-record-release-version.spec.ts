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

function release(version: string) {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "leads" },
    spec: {
      commit,
      version,
      components: {
        frontend: {
          digest,
          attestation: `ghcr.io/corekraft/leads/frontend@sha256:${"c".repeat(64)}`,
        },
      },
    },
  };
}

function releaseErrors(manifest: unknown) {
  return releaseFileErrors({ file, stem: "leads", manifest, releaseSchema });
}

test("the release schema accepts a release file that names its deployed version as vX.Y.Z", () => {
  expect(releaseErrors(release("v1.2.3"))).toEqual([]);
});

test("the release schema refuses a release file whose version is not vX.Y.Z, naming spec.version", () => {
  expect(releaseErrors(release("1.2.3"))).toEqual([
    expect.stringContaining("spec.version"),
  ]);
});
