import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "./index.js";

const ticket = "https://github.com/corekraft/kore/issues/7025";
const named = [
  "/apps/undercurrent/frontend/src/SummaryBar.test.tsx",
  "/apps/undercurrent/frontend/src/availability-marks.test.tsx",
  "/apps/undercurrent/schema/check.mjs",
];

async function dynamicRegexpRule(): Promise<string> {
  const text = await readFile(
    join(await findRoot(), "infra/policies/semgrep/kore-node.yaml"),
    "utf8",
  );
  const start = text.indexOf("- id: kore-dynamic-regexp");
  assert.notEqual(start, -1, "the rule kore-dynamic-regexp must exist");
  const next = text.indexOf("\n  - id:", start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

function excludedPaths(rule: string): string[] {
  const block = rule.slice(rule.indexOf("exclude:"), rule.indexOf("metadata:"));
  return [...block.matchAll(/^\s+- (\S+)$/gm)].map((match) => match[1]!);
}

test("the dynamic-regexp rule excludes exactly the three named copied files of apps/undercurrent", async () => {
  const paths = excludedPaths(await dynamicRegexpRule());
  const copied = paths.filter((path) => path.startsWith("/apps/undercurrent/"));
  assert.deepEqual([...copied].sort(), [...named].sort());
});

test("the dynamic-regexp rule carries the ticket of its named exclusions as a value", async () => {
  const rule = await dynamicRegexpRule();
  assert.match(rule, new RegExp(`exclusion-ticket: "${ticket}"`));
});

test("no copied file is excluded by a pattern: an unnamed file of apps/undercurrent is still scanned", async () => {
  const paths = excludedPaths(await dynamicRegexpRule());
  for (const path of paths.filter((entry) => entry.includes("undercurrent"))) {
    assert.equal(
      path.includes("*"),
      false,
      `${path} is a pattern, not a named file`,
    );
    assert.ok(named.includes(path), `${path} is excluded but not named`);
  }
});
