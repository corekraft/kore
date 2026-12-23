import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const request =
  "[Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265), the request to Suborg tenancy";

const root = await findRoot();

test.skip(`the suborg store renders an OpenBao provider behind suborg-secret-store-openbao, with role kore-suborgs and the reader ServiceAccount kore-secret-reader, once ${request} lands`, async () => {
  const text = await readFile(
    join(
      root,
      "infra/charts/platform-apis/templates/organization-composition.yaml",
    ),
    "utf8",
  );
  for (const [pattern, why] of [
    [
      /suborg-secret-store-openbao/,
      "the store must read the flag suborg-secret-store-openbao",
    ],
    [/vault:/, "the store must use the vault provider"],
    [
      /role: kore-suborgs/,
      "the store must authenticate to the role kore-suborgs",
    ],
    [
      /name: kore-secret-reader/,
      "the store must authenticate with the ServiceAccount kore-secret-reader",
    ],
    [
      /namespaces:\s*\n\s*- \{\{ \$suborg\.metadata\.name \}\}/,
      "the store's namespace condition must stay",
    ],
  ] as const) {
    assert.match(text, pattern, why);
  }
});
