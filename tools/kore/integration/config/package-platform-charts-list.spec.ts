import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const EXCEPTIONS: Record<string, string> = {};

type Component = { name: string; phase: string; owner?: string; kind: string };

async function catalogComponents(): Promise<Component[]> {
  const text = await readFile(
    join(await findRoot(), "infra/catalog/components.yaml"),
    "utf8",
  );
  return (JSON.parse(text) as { components: Component[] }).components;
}

async function publishList(): Promise<string[]> {
  const text = await readFile(
    join(await findRoot(), ".github/scripts/package-platform-charts.sh"),
    "utf8",
  );
  const block = /^names=\(\n([\s\S]*?)\n\)/m.exec(text);
  assert.ok(
    block,
    "names=(...) list exists in .github/scripts/package-platform-charts.sh",
  );
  return (block[1] ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

test("the chart publish list names every Argo CD configuration chart", async () => {
  for (const [name, reason] of Object.entries(EXCEPTIONS)) {
    assert.notEqual(
      reason.trim(),
      "",
      `Give ${name} a reason in EXCEPTIONS, or remove it`,
    );
  }
  const listed = new Set(await publishList());
  const missing = (await catalogComponents())
    .filter(
      (component) =>
        component.owner === "argocd" &&
        component.phase === "configuration" &&
        (component.kind === "local-chart" || component.kind === "manifest"),
    )
    .map((component) => component.name)
    .filter((name) => !listed.has(name) && !Object.hasOwn(EXCEPTIONS, name));
  assert.deepEqual(
    missing,
    [],
    `Add each name to names=(...) in .github/scripts/package-platform-charts.sh, or give it a reason in EXCEPTIONS: ${missing.join(", ")}`,
  );
});

test("the chart publish list names each chart once", async () => {
  const names = await publishList();
  const repeated = [
    ...new Set(names.filter((name, index) => names.indexOf(name) !== index)),
  ];
  assert.deepEqual(
    repeated,
    [],
    `Remove the repeated names from names=(...) in .github/scripts/package-platform-charts.sh: ${repeated.join(", ")}`,
  );
});
