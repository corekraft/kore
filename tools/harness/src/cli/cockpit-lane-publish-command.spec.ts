import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { cockpitCommands } from "./cockpit-commands.js";
import { fakeContext } from "./command-support.js";

const FILES: Record<string, string> = {
  "/home/x/lanes/undercurrent-lead.state": "",
  "/home/x/lanes/handoff/undercurrent-lead.md":
    "## Cockpit\nGoal: An invented goal\nNow: An invented step",
  "/main/.kore/state/sessions/writer-one.json": JSON.stringify({
    name: "writer-one",
    paneId: "t2",
    backend: "hc",
    terminal: "t2",
    role: "writer",
    model: "invented",
    effort: "high",
    createdAt: "2026-01-02T00:00:00.000Z",
  }),
};

vi.mock("../session/index.js", async (original) => ({
  ...(await original<typeof import("../session/index.js")>()),
  terminalsFor: () => ({
    list: async () => [
      { id: "t1", name: "undercurrent-lead", state: "live" },
      { id: "t2", name: "writer-one", parent: "t1", state: "live" },
    ],
    get: async () => ({ error: { kind: "not-found", message: "gone" } }),
  }),
}));

function context(env: Record<string, string>) {
  const found = fakeContext({ options: { "dry-run": true } });
  found.deps.env = env;
  found.deps.fs = {
    readFile: async (path: string) => FILES[path]!,
    writeFile: async () => undefined,
    remove: async () => undefined,
    exists: async (path: string) => path in FILES,
    mtimeMs: async () => 0,
  } as unknown as FileSystem;
  const ran: string[] = [];
  const answers: Record<string, unknown> = {
    gh: {
      data: { repository: { open: { nodes: [] }, merged: { nodes: [] } } },
    },
  };
  found.deps.runner = {
    run: async (command) => {
      ran.push(command);
      return { code: 0, stdout: JSON.stringify(answers[command]), stderr: "" };
    },
  };
  return { ...found, ran };
}

const run = (found: ReturnType<typeof context>) =>
  cockpitCommands["lane-publish"]!.run(found.context);

describe("harness cockpit lane-publish", () => {
  it("builds the record from HOME/lanes, the terminals and the session records, with one GitHub query", async () => {
    const found = context({ HOME: "/home/x", KORE_ROOT: "/main" });

    expect([await run(found), found.err()]).toEqual([0, ""]);

    expect(JSON.parse(found.out())).toMatchObject({
      name: "undercurrent",
      writers: [{ name: "writer-one", state: "working" }],
    });
    expect(found.ran).toEqual(["gh", "node", "node"]);
  });

  it("refuses to guess the lane folder when HOME is not set and --lanes-dir is not given", async () => {
    const found = context({ KORE_ROOT: "/main" });

    expect(await run(found)).toBe(1);

    expect(found.err()).toBe(
      "HOME is not set. Pass --lanes-dir with the folder that holds the lane files.\n",
    );
    expect(found.ran).toEqual([]);
  });
});
