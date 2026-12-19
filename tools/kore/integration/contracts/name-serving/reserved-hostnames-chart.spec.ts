import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../../src/config/index.js";

const catalogFile = "infra/catalog/reserved-hostnames.json";
const chartDir = "infra/charts/kore-hostname-ownership-templates";
const chartCopy = `${chartDir}/files/reserved-hostnames.json`;

test("the reserved-name copy inside the templates chart is byte-identical to the file kore validate reads", async () => {
  const { root } = await loadRepository("local");
  const catalog = await readFile(join(root, catalogFile), "utf8");
  const copy = await readFile(join(root, chartCopy), "utf8");
  assert.equal(
    copy,
    catalog,
    `${chartCopy} differs from ${catalogFile}: copy ${catalogFile} over it, so the synced ConfigMap refuses the names that kore validate refuses`,
  );
});

test("the rendered ConfigMap carries the reserved names as kore-reserved-hostnames in kore-system", async () => {
  const { root } = await loadRepository("local");
  const catalog = await readFile(join(root, catalogFile), "utf8");
  const output = execFileSync(
    "helm",
    ["template", "kore-hostname-ownership-templates", chartDir],
    { cwd: root, encoding: "utf8" },
  );
  assert.match(output, /^kind: ConfigMap$/m);
  assert.match(output, /^  name: kore-reserved-hostnames$/m);
  assert.match(output, /^  namespace: kore-system$/m);
  const indented = catalog
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
  assert.ok(
    output.includes(indented),
    "the ConfigMap's reserved-hostnames.json does not carry the reserved-name file: render the chart and compare with infra/catalog/reserved-hostnames.json",
  );
});
