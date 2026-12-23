import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const request =
  "[Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265), the request to App release";

const root = await findRoot();

test.skip(`the ApplicationSet passes the flag suborg-secret-store-openbao to the workload chart, once ${request} lands`, async () => {
  const text = await readFile(
    join(
      root,
      "infra/charts/golden-path-delivery/templates/applicationset.yaml",
    ),
    "utf8",
  );
  assert.match(
    text,
    /suborg-secret-store-openbao/,
    "the ApplicationSet must pass the flag suborg-secret-store-openbao into the chart's features",
  );
});
