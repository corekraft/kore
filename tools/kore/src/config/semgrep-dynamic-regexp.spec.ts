import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "./index.js";

const ticket = "https://github.com/corekraft/kore/issues/7025";

async function ruleText(file: string, id: string): Promise<string> {
  const text = await readFile(await rulePath(file), "utf8");
  return ruleBlock(text, id);
}

async function rulePath(file: string): Promise<string> {
  return join(await findRoot(), "infra/policies/semgrep", file);
}

function ruleBlock(text: string, id: string): string {
  const start = startOfRule(text, id);
  const next = text.indexOf("\n  - id:", start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

function startOfRule(text: string, id: string): number {
  const start = text.indexOf(`- id: ${id}`);
  assert.notEqual(start, -1, `the rule ${id} must exist`);
  return start;
}

const NODE_PATTERN = "new RegExp(node.pattern)";

async function listedRule(): Promise<string> {
  return ruleText(
    "kore-node-listed-files.yaml",
    "kore-dynamic-regexp-exempt-files",
  );
}

async function listedFixture(): Promise<string> {
  const file = "kore-node-listed-files.ts";
  return readFile(await rulePath(file), "utf8");
}

function exemptsNodePattern(rule: string): boolean {
  return rule.includes(NODE_PATTERN);
}

function marksNodePatternRefused(fixture: string): boolean {
  return /\/\/ ruleid: kore-dynamic-regexp-exempt-files\nnew RegExp\(node\.pattern\);/.test(
    fixture,
  );
}

async function dynamicRegexpRule(): Promise<string> {
  return ruleText("kore-node.yaml", "kore-dynamic-regexp");
}

function excludedPaths(rule: string): string[] {
  const block = rule.slice(rule.indexOf("exclude:"), rule.indexOf("metadata:"));
  return [...block.matchAll(/^\s+- (\S+)$/gm)].map((match) => match[1]!);
}

test("the dynamic-regexp rule excludes no file of apps/undercurrent, by name or by pattern", async () => {
  const paths = excludedPaths(await dynamicRegexpRule());
  assert.deepEqual(
    paths.filter(
      (path) =>
        path.includes("undercurrent") ||
        path.includes("*") ||
        path.startsWith("/apps/"),
    ),
    [],
  );
});

test("the dynamic-regexp rule carries the ticket of its named exclusions as a value", async () => {
  const rule = await dynamicRegexpRule();
  assert.match(rule, new RegExp(`exclusion-ticket: "${ticket}"`));
});

test("the listed-files rule refuses a node pattern", async () => {
  assert.equal(exemptsNodePattern(await listedRule()), false);
});

test("the listed-files fixture marks a node pattern as refused", async () => {
  assert.equal(marksNodePatternRefused(await listedFixture()), true);
});
