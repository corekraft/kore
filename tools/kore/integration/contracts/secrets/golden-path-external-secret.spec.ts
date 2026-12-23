import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const request =
  "[Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265), the request to Golden path";

const root = await findRoot();

test.skip(`the ExternalSecret names the store suborg-<organization> and reads the property value, and keeps its key, once ${request} lands`, async () => {
  const text = await readFile(
    join(
      root,
      "infra/charts/golden-path-workload/templates/service-env-secrets.yaml",
    ),
    "utf8",
  );
  assert.match(
    text,
    /name: suborg-/,
    "the ExternalSecret must name the store suborg-<organization>",
  );
  assert.match(
    text,
    /property: value/,
    "the ExternalSecret must read the property value of the KV version 2 secret",
  );
  assert.match(
    text,
    /key: \{\{ \.key \| quote \}\}/,
    "the key check of the chart must stay",
  );
});
