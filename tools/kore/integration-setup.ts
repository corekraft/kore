import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

if (process.env.KORE_HOST_ROOT === undefined) {
  const savedTmpdir = process.env.TMPDIR;
  const host = mkdtempSync(
    join(
      process.env.KORE_TEST_RUN_ROOT ?? tmpdir(),
      `kore-integration-host-${process.pid}-`,
    ),
  );
  process.env.KORE_HOST_ROOT = host;
  process.env.TMPDIR = host;
  afterAll(() => {
    delete process.env.KORE_HOST_ROOT;
    if (savedTmpdir === undefined) {
      delete process.env.TMPDIR;
    } else {
      process.env.TMPDIR = savedTmpdir;
    }
    rmSync(host, { recursive: true, force: true });
  });
}
