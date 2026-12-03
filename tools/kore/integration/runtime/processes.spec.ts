import { expect, test, vi } from "vitest";

test("lists host processes with pid and full command line", async () => {
  const { listHostProcesses } = await vi.importActual<
    typeof import("../../src/runtime/processes.js")
  >("../../src/runtime/processes.js");
  const entries = await listHostProcesses();
  const self = entries.find((entry) => entry.pid === process.pid);
  expect(self?.command).toContain("node");
});
