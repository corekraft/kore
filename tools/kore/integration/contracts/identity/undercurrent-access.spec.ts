import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

type ServiceRecord = {
  metadata: { name: string };
  spec: {
    organization: string;
    gateway?: string;
    components: {
      frontend: { access?: string };
      bff: { access?: string };
    };
  };
};

const readRecord = async (): Promise<ServiceRecord> => {
  const path = join(
    await findRoot(),
    "infra/environments/vps/services/undercurrent.json",
  );
  const record: ServiceRecord = JSON.parse(await readFile(path, "utf8"));
  return record;
};

test.skip("request 6912: [Capability request: the Undercurrent record on vps states public-user](https://github.com/corekraft/kore/issues/6912) gives its frontend and bff components public-user access and sets no gateway, once its request lands", async () => {
  const { spec } = await readRecord();
  assert.equal(
    spec.components.frontend.access,
    "public-user",
    'spec.components.frontend.access is not "public-user": set it in infra/environments/vps/services/undercurrent.json',
  );
  assert.equal(
    spec.components.bff.access,
    "public-user",
    'spec.components.bff.access is not "public-user": set it in infra/environments/vps/services/undercurrent.json',
  );
  assert.equal(
    spec.gateway,
    undefined,
    `spec.gateway is "${spec.gateway}": remove it from infra/environments/vps/services/undercurrent.json so Undercurrent serves on its public name`,
  );
});

test("the Undercurrent record is the service undercurrent in the platform organization", async () => {
  const { metadata, spec } = await readRecord();
  assert.equal(
    metadata.name,
    "undercurrent",
    `metadata.name is "${metadata.name}", not "undercurrent": the file infra/environments/vps/services/undercurrent.json must hold the Undercurrent record`,
  );
  assert.equal(
    spec.organization,
    "platform",
    `spec.organization is "${spec.organization}", not "platform": set it in infra/environments/vps/services/undercurrent.json`,
  );
});
