import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, vi } from "vitest";

vi.mock("./runtime/processes.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./runtime/processes.js")>();
  const noHostProcesses = async () => [];
  return {
    ...actual,
    listHostProcesses: noHostProcesses,
    terminateMatching: (
      ...[matches, describe, control = {}]: Parameters<
        typeof actual.terminateMatching
      >
    ) =>
      actual.terminateMatching(matches, describe, {
        listProcesses: noHostProcesses,
        ...control,
      }),
  };
});

if (process.env.KORE_HOST_ROOT === undefined) {
  const savedTmpdir = process.env.TMPDIR;
  const host = mkdtempSync(
    join(
      process.env.KORE_TEST_RUN_ROOT ?? tmpdir(),
      `kore-unit-host-${process.pid}-`,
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
