import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import {
  cleanupWorkspaces,
  failureOf,
  lines,
  NAMES,
  rowsFor,
  runPublish,
  runVerify,
} from "./platform-charts-parallel-support.js";

afterEach(cleanupWorkspaces);

test("lock verification runs in parallel and one failed entry names its chart", async () => {
  const rows = rowsFor(NAMES);
  const parallel = await runVerify(rows, { FAKE_VERIFY_WAIT: "0.3" });
  assert.equal(parallel.result.status, 0, failureOf(parallel.result));
  assert.ok(
    parallel.elapsedMs < 1500,
    `8 verifications of 0.3s each must overlap, took ${parallel.elapsedMs}ms`,
  );
  assert.equal(lines(parallel.env.FAKE_VERIFIES).length, NAMES.length);
  assert.match(parallel.summary.join("\n"), /^verify lock: \d+s$/m);
  const failedRun = await runVerify(rowsFor(NAMES.slice(0, 3)), {
    FAKE_FAIL_VERIFY: NAMES[1] ?? "",
  });
  assert.notEqual(failedRun.result.status, 0);
  assert.match(
    failureOf(failedRun.result),
    new RegExp(`::error::chart ${NAMES[1]} failed`),
  );
  assert.match(failureOf(failedRun.result), /signature verification failed/);
});

test("the publish script runs at most 8 charts at once", async () => {
  const rows = rowsFor([...NAMES, "kore-extra-one", "kore-extra-two"]);
  const run = await runPublish(rows, "tag", {
    FAKE_WAIT: "0.2",
    FAKE_TRACK: "1",
  });
  assert.equal(run.result.status, 0, failureOf(run.result));
  const counts = lines(run.env.FAKE_ACTIVE_COUNTS).map(Number);
  assert.equal(counts.length, rows.length);
  const most = Math.max(...counts);
  assert.ok(most <= 8, `at most 8 charts run at once, saw ${most}`);
  assert.ok(most > 1, "the charts overlap");
});

test("the lock verification runs at most 8 entries at once", async () => {
  const rows = rowsFor([...NAMES, "kore-extra-one", "kore-extra-two"]);
  const run = await runVerify(rows, {
    FAKE_VERIFY_WAIT: "0.2",
    FAKE_TRACK: "1",
  });
  assert.equal(run.result.status, 0, failureOf(run.result));
  const counts = lines(run.env.FAKE_ACTIVE_COUNTS).map(Number);
  assert.equal(counts.length, rows.length);
  const most = Math.max(...counts);
  assert.ok(most <= 8, `at most 8 entries verify at once, saw ${most}`);
  assert.ok(most > 1, "the entries overlap");
});

test("lock verification prints every entry log under its name in lock order", async () => {
  const rows = rowsFor(NAMES.slice(0, 3));
  const run = await runVerify(rows);
  assert.equal(run.result.status, 0, failureOf(run.result));
  const output = String(run.result.stderr ?? "");
  let previous = -1;
  for (const row of rows) {
    const header = output.indexOf(`=== ${row.name} ===`);
    assert.ok(header > previous, `${row.name} header is in lock order`);
    const line = output.indexOf(`${row.name}: verified`, header);
    assert.ok(line > header, `${row.name} log is below its name`);
    previous = line;
  }
});
