import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const PAGE =
  "docs/domains/platform-releases/platform-changes-reaching-all-users.md";
const GAPS_HEADING = "## Gaps";
const REASON_PREFIX = "no staged path, because ";

async function readPage(): Promise<string> {
  return readFile(join(await findRoot(), PAGE), "utf8");
}

function gapRows(page: string): string[][] {
  const start = page.indexOf(GAPS_HEADING);
  assert.notEqual(start, -1, `${PAGE} has no "${GAPS_HEADING}" heading`);
  const rest = page.slice(start + GAPS_HEADING.length);
  const section = rest.split(/^## /m)[0] ?? "";
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
}

test("the draft lists nine gaps, one row for each of the nine gap rows of the brief", async () => {
  const rows = gapRows(await readPage());
  assert.equal(rows.length, 9);
});

test("each gap row gives a reason that starts with the no-staged-path line", async () => {
  for (const [name, reason] of gapRows(await readPage())) {
    assert.ok(
      reason?.startsWith(REASON_PREFIX),
      `the row "${name}" gives no reason that starts with "${REASON_PREFIX}"`,
    );
  }
});

test("each gap row names an owning product, dormant or unclear where the owner is", async () => {
  const rows = gapRows(await readPage());
  for (const row of rows) {
    assert.equal(row.length, 3, `the row "${row[0]}" has no owner column`);
    assert.ok(row[2]?.length, `the row "${row[0]}" names no owning product`);
  }
  const owners = rows.map((row) => row[2] ?? "").join("\n");
  assert.match(owners, /Admission policy \(dormant/);
  assert.match(owners, /Operator portal and GitOps \(dormant/);
  assert.match(owners, /Unclear/);
});

test("the draft leaves out the k3s pin upgrade, which needs no ticket", async () => {
  const names = gapRows(await readPage()).map((row) => row[0] ?? "");
  assert.ok(
    names.every((name) => !/k3s pin/i.test(name)),
    "the k3s pin upgrade is listed as a gap",
  );
});

test("the draft holds no secret value, path to a value, token or key material", async () => {
  const page = await readPage();
  const secretShapes =
    /AGE-SECRET-KEY|-----BEGIN|\bhvs\.|\bs\.[A-Za-z0-9]{16,}|\beyJ[A-Za-z0-9_-]{10,}|\b(password|token|key)\s*[:=]\s*\S/i;
  assert.doesNotMatch(page, secretShapes);
});

test("the draft refers to each record by its title, not by its number", async () => {
  const page = await readPage();
  const prose = page.replace(/\]\([^)]*\)/g, "]");
  assert.doesNotMatch(prose, /#\d|\bADR\s+\d|\b0\d{3}\b/);
});
