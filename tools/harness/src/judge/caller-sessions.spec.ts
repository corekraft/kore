import { describe, expect, it, vi } from "vitest";
import type { ProcessEntry, ProcessTable } from "../runtime/index.js";
import { claudeStartsAbove, sessionAbove } from "./caller-sessions.js";

vi.mock("../runtime/index.js", () => ({}));

const START = new Map([
  ["KORE_ROLE", "judge"],
  ["KORE_AGENT", "judge-a"],
]);

function table(...parents: ProcessEntry[]) {
  const startValues = vi.fn<ProcessTable["startValues"]>(() =>
    Promise.resolve(START),
  );
  const entry: ProcessTable["entry"] = (pid) => Promise.resolve(parents[pid]);
  return { pid: 0, entry, startValues };
}

const process = (parent: number, name: string): ProcessEntry => ({
  parent,
  name,
  program: undefined,
});
const own = process(1, "node");
const claude = process(0, "claude");

describe("the claude processes above the command", () => {
  it("are asked for the role and the name alone", async () => {
    const processes = table(own, claude);

    await expect(claudeStartsAbove(processes)).resolves.toEqual([START]);
    expect(processes.startValues).toHaveBeenCalledExactlyOnceWith(1, [
      "KORE_ROLE",
      "KORE_AGENT",
    ]);
  });

  it("cannot be read when a parent repeats", async () => {
    const processes = table(own, process(1, "bash"));

    await expect(claudeStartsAbove(processes)).resolves.toMatchObject({
      code: "processes-unreadable",
    });
  });

  it("carry the cause of a read that fails", async () => {
    const processes = table(own, claude);
    processes.startValues.mockRejectedValue(
      Object.assign(new Error("EMFILE"), { code: "EMFILE" }),
    );

    await expect(claudeStartsAbove(processes)).resolves.toEqual({
      code: "processes-unreadable",
      cause: "the processes above this command cannot be read.",
      detail: "EMFILE",
      fix: "Rerun the command. If it fails again, run it on the Linux host.",
    });
  });

  it("carries a read failure that the process table wrapped, by its cause", async () => {
    const processes = table(own, claude);
    const wrapped = new Error("Reading /proc/2/environ failed: EMFILE.", {
      cause: Object.assign(new Error("EMFILE"), { code: "EMFILE" }),
    });
    processes.startValues.mockRejectedValue(wrapped);

    await expect(claudeStartsAbove(processes)).resolves.toMatchObject({
      code: "processes-unreadable",
      detail: "Reading /proc/2/environ failed: EMFILE.",
    });
  });

  it("rethrows a read error that carries no file or process code", async () => {
    const processes = table(own, claude);
    const bug = new TypeError("the table has no entry method");
    processes.startValues.mockRejectedValue(bug);

    await expect(claudeStartsAbove(processes)).rejects.toBe(bug);
  });
});

describe("the session the claude processes claim", () => {
  it("is the one role and name they share", () => {
    expect(sessionAbove([START, START])).toEqual({
      role: "judge",
      name: "judge-a",
    });
  });

  it("is none when they differ", () => {
    const writer = new Map([...START, ["KORE_ROLE", "writer"]]);

    expect(sessionAbove([START, writer])).toMatchObject({
      code: "sessions-differ",
    });
  });
});
