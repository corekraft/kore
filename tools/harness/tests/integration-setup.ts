import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

const savedTmpdir = process.env.TMPDIR;
const host = mkdtempSync(
  join(
    process.env.KORE_TEST_RUN_ROOT ?? tmpdir(),
    `harness-integration-host-${process.pid}-`,
  ),
);
process.env.TMPDIR = host;
afterAll(() => {
  if (savedTmpdir === undefined) {
    delete process.env.TMPDIR;
  } else {
    process.env.TMPDIR = savedTmpdir;
  }
  rmSync(host, { recursive: true, force: true });
});
