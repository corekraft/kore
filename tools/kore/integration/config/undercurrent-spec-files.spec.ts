import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { main } from "../../src/testing/index.js";

const repository = new URL("../../../../", import.meta.url);

const databaseEntry = {
  name: "undercurrent-db",
  version: 18,
  size: "1Gi",
  retentionPolicy: "Retain",
};

function specPath(environment: string): string {
  return `infra/environments/${environment}/services/undercurrent.json`;
}

async function committedSpec(environment: string): Promise<{
  metadata: { name: string };
  spec: Record<string, unknown>;
}> {
  return JSON.parse(
    await readFile(new URL(specPath(environment), repository), "utf8"),
  ) as { metadata: { name: string }; spec: Record<string, unknown> };
}

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "kore-uc-spec-files-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

beforeEach(async () => {
  await rm(join(root, "infra"), { recursive: true, force: true });
  await rm(join(root, "apps"), { recursive: true, force: true });
  await cp(new URL("infra/", repository), join(root, "infra"), {
    recursive: true,
  });
  await cp(new URL("apps/", repository), join(root, "apps"), {
    recursive: true,
  });
  await rm(join(root, "docs"), { recursive: true, force: true });
  await cp(
    new URL("docs/decisions/", repository),
    join(root, "docs/decisions"),
    { recursive: true },
  );
  await cp(new URL(".sops.yaml", repository), join(root, ".sops.yaml"));
  process.env.KORE_ROOT = root;
});

const copiedMetadata = {
  name: "undercurrent",
  annotations: { "argocd.argoproj.io/compare-options": "IgnoreExtraneous" },
};

test("the nonprod Undercurrent spec file claims the platform organization and nonprod alone, with undercurrent-db without backup", async () => {
  const record = await committedSpec("nonprod");
  expect(record).toEqual({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: copiedMetadata,
    spec: {
      organization: "platform",
      repository: "github.com/corekraft/undercurrent",
      environments: ["nonprod"],
      gateway: "internal",
      components: { frontend: {}, bff: {} },
      databases: [{ ...databaseEntry, backup: false }],
    },
  });
});

test("the prod Undercurrent spec file claims the platform organization and prod alone, with undercurrent-db and backup off until the data owner decides", async () => {
  const record = await committedSpec("prod");
  expect(record).toEqual({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: copiedMetadata,
    spec: {
      organization: "platform",
      repository: "github.com/corekraft/undercurrent",
      environments: ["prod"],
      gateway: "internal",
      components: { frontend: {}, bff: {} },
      databases: [{ ...databaseEntry, backup: false }],
    },
  });
});

test("kore validate accepts the nonprod Undercurrent spec file beside the legacy record", async () => {
  expect(await main(["validate", "--environment", "nonprod"])).toBe(0);
});

test("kore validate accepts the prod Undercurrent spec file beside the legacy record", async () => {
  expect(await main(["validate", "--environment", "prod"])).toBe(0);
});
