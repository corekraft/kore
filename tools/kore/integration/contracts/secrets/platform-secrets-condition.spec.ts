import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const request =
  "[Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265), the request to Operator portal and GitOps";

const root = await findRoot();

test.skip(`the platform-secrets condition selects no organization label, and keeps its flag platform-secrets-namespace-condition, once ${request} lands`, async () => {
  const text = await readFile(
    join(root, "infra/charts/platform-config/templates/secret-store.yaml"),
    "utf8",
  );
  assert.match(
    text,
    /platform-secrets-namespace-condition/,
    "the condition must stay behind its flag",
  );
  assert.doesNotMatch(
    text,
    /platform\.kore\.dev\/organization/,
    "the condition must drop the organization label selector and list the platform namespaces that read the store",
  );
});
