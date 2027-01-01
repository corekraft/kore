import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { afterEach, test } from "vitest";
import {
  CHART_REPO,
  cleanupWorkspaces,
  digestOf,
  failureOf,
  IDENTITY,
  lines,
  NAMES,
  rowsFor,
  runPublish,
} from "./platform-charts-parallel-support.js";

afterEach(cleanupWorkspaces);

function sortedNames(refs: string[]): string[] {
  return refs
    .map((ref) => ref.split("@")[0]?.split("/").pop() ?? "")
    .sort((a, b) => a.localeCompare(b));
}

function assertLock(
  run: Awaited<ReturnType<typeof runPublish>>,
  rows: ReturnType<typeof rowsFor>,
): void {
  const expectedEntries = rows.map((row) => ({
    key: row.name,
    value: {
      chart: `${CHART_REPO}/${row.name}`,
      version: row.version,
      digest: digestOf(row),
      signer: IDENTITY,
    },
  }));
  assert.equal(
    run.entriesText,
    `${expectedEntries.map((entry) => JSON.stringify(entry)).join("\n")}\n`,
  );
  const lock = JSON.parse(
    spawnSync(
      "jq",
      [
        "-s",
        "--arg",
        "signer",
        IDENTITY,
        "{version: 1, authorizedSigners: [$signer], entries: from_entries}",
        run.entries,
      ],
      { encoding: "utf8" },
    ).stdout,
  );
  assert.deepEqual(lock, {
    version: 1,
    authorizedSigners: [IDENTITY],
    entries: Object.fromEntries(
      expectedEntries.map((entry) => [entry.key, entry.value]),
    ),
  });
}

function assertPerChartTuf(run: Awaited<ReturnType<typeof runPublish>>): void {
  const chartTuf = lines(run.env.FAKE_TUF)
    .filter((line) => !line.startsWith("initialize "))
    .map((line) => line.split(" "));
  for (const name of NAMES) {
    const own = new Set(
      chartTuf.filter((parts) => parts[1] === name).map((parts) => parts[2]),
    );
    assert.equal(own.size, 1, `${name} used ${[...own].join(", ")}`);
    assert.notEqual([...own][0], "unset", `${name} used the default TUF root`);
  }
  assert.equal(
    new Set(chartTuf.map((parts) => parts[2])).size,
    NAMES.length,
    "two charts shared one TUF root",
  );
}

test("the publish script writes the sequential lock entries in packaged order and runs the charts at once", async () => {
  const rows = rowsFor(NAMES);
  const run = await runPublish(rows, "tag", { FAKE_WAIT: "0.3" });
  assert.equal(run.result.status, 0, failureOf(run.result));
  assert.ok(
    run.elapsedMs < 1500,
    `8 charts of 0.3s each must overlap, took ${run.elapsedMs}ms`,
  );
  assertLock(run, rows);
  const expectedNames = [...NAMES].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(sortedNames(lines(run.env.FAKE_SIGNS)), expectedNames);
  assert.deepEqual(sortedNames(lines(run.env.FAKE_VERIFIES)), expectedNames);
  assertPerChartTuf(run);
  assert.match(run.summary.join("\n"), /^publish charts: \d+s$/m);
});

test("a failed chart fails the publish script, names the chart and writes no entries", async () => {
  const rows = rowsFor(NAMES.slice(0, 3));
  const failed = rows[1]?.name ?? "";
  const run = await runPublish(rows, "tag", { FAKE_FAIL_CHART: failed });
  assert.notEqual(run.result.status, 0);
  assert.match(
    failureOf(run.result),
    /signing failed|registry refused the push/,
  );
  assert.match(
    failureOf(run.result),
    new RegExp(`::error::chart ${failed} failed`),
  );
  assert.equal(existsSync(run.entries), false);
});

test("main mode signs only a digest the main identity does not already verify", async () => {
  const rows = rowsFor(NAMES.slice(0, 3));
  const passes = await runPublish(rows, "main");
  assert.equal(passes.result.status, 0, failureOf(passes.result));
  assert.deepEqual(lines(passes.env.FAKE_SIGNS), []);
  assert.equal(lines(passes.env.FAKE_VERIFIES).length, rows.length);
  const fails = await runPublish(rows, "main", {
    FAKE_FAIL_VERIFY: rows.map((row) => row.name).join(","),
  });
  assert.equal(fails.result.status, 0, failureOf(fails.result));
  assert.equal(lines(fails.env.FAKE_SIGNS).length, rows.length);
});

test("the publish script prints every chart log under its name in packaged order", async () => {
  const rows = rowsFor(NAMES);
  const run = await runPublish(rows, "tag");
  assert.equal(run.result.status, 0, failureOf(run.result));
  const output = String(run.result.stderr ?? "");
  const headers = rows.map((row) => output.indexOf(`=== ${row.name} ===`));
  for (const [index, row] of rows.entries()) {
    const header = headers[index] ?? -1;
    assert.ok(header >= 0, `header for ${row.name}`);
    if (index > 0) {
      assert.ok(
        header > (headers[index - 1] ?? -1),
        `${row.name} header is in packaged order`,
      );
    }
    const digest = output.indexOf(`Digest: ${digestOf(row)}`, header);
    assert.ok(digest > header, `digest of ${row.name} is below its name`);
    const next = headers[index + 1] ?? output.length;
    assert.ok(digest < next, `digest of ${row.name} is inside its block`);
  }
});

test("tag mode fails when cosign verify refuses the signature, names the chart and writes no entries", async () => {
  const rows = rowsFor(NAMES.slice(0, 3));
  const failed = rows[1]?.name ?? "";
  const run = await runPublish(rows, "tag", { FAKE_FAIL_VERIFY: failed });
  assert.notEqual(run.result.status, 0);
  assert.match(failureOf(run.result), /signature verification failed/);
  assert.match(
    failureOf(run.result),
    new RegExp(`::error::chart ${failed} failed`),
  );
  assert.equal(existsSync(run.entries), false);
});

test("tag mode fails when the registry digest differs, names the chart and writes no entries", async () => {
  const rows = rowsFor(NAMES.slice(0, 3));
  const failed = rows[1]?.name ?? "";
  const run = await runPublish(rows, "tag", { FAKE_WRONG_DIGEST: failed });
  assert.notEqual(run.result.status, 0);
  assert.match(
    failureOf(run.result),
    /already published with a different digest/,
  );
  assert.match(
    failureOf(run.result),
    new RegExp(`::error::chart ${failed} failed`),
  );
  assert.equal(existsSync(run.entries), false);
});
