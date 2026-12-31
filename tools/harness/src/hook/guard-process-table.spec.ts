import { describe, expect, it, vi } from "vitest";
import { procfsTable } from "./guard-process-table.js";

const files = (entries: Record<string, string>) =>
  vi.fn((path: string): string | undefined => entries[path]);

describe("the process table read from /proc", () => {
  it("names a process by the command name in its comm file", () => {
    const read = files({ "/proc/1127/comm": "systemd\n" });
    expect(procfsTable(read, 500).nameOf(1127)).toBe("systemd");
  });

  it("names no process that has no comm file", () => {
    expect(procfsTable(files({}), 500).nameOf(77)).toBeUndefined();
  });

  it("lists the ancestors of the session, from its parent up to pid 1", () => {
    const read = files({
      "/proc/500/status": "Name:\tclaude\nPPid:\t1127\n",
      "/proc/1127/status": "Name:\tsystemd\nPPid:\t1\n",
      "/proc/1/status": "Name:\tsystemd\nPPid:\t0\n",
    });
    expect(procfsTable(read, 500).ancestorsOfSession()).toEqual([500, 1127, 1]);
  });

  it("stops the list where a pid has no status file", () => {
    const read = files({ "/proc/500/status": "Name:\tclaude\nPPid:\t1127\n" });
    expect(procfsTable(read, 500).ancestorsOfSession()).toEqual([500, 1127]);
  });

  it("stops the list where the parents form a cycle", () => {
    const read = files({
      "/proc/5/status": "PPid:\t6\n",
      "/proc/6/status": "PPid:\t5\n",
    });
    expect(procfsTable(read, 5).ancestorsOfSession()).toEqual([5, 6]);
  });

  it("reads nothing until a lookup is asked", () => {
    const read = files({});
    procfsTable(read, 500);
    expect(read).not.toHaveBeenCalled();
  });
});
