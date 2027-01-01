import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import {
  cleanupWorkspaces,
  failureOf,
  lines,
  NAMES,
  rowsFor,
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
