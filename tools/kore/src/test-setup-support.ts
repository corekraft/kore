import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";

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
  const host = mkdtempSync(join(tmpdir(), "kore-unit-host-"));
  process.env.KORE_HOST_ROOT = host;
  process.on("exit", () => rmSync(host, { recursive: true, force: true }));
}
