import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";

const check = await vi.importActual<{
  OWNER_NAMES: [string, string];
  run: (
    args: string[],
    read: (path: string) => string | undefined,
  ) => { code: number; lines: string[] };
}>("../../../../apps/undercurrent/schema/check-factory-redaction.mjs");
const [fullName, handle] = check.OWNER_NAMES;

const NAMES = [
  ["the owner handle", handle],
  ["the owner full name", fullName.replaceAll(" ", "-")],
  ["an email address", ["someone", "example.test"].join("@")],
  ["a /home path", "/home/invented"],
  ["a token shape", ["gh", "p_", "a".repeat(20)].join("")],
] as const;

function posting(name: string, line = "Now: A step", more = {}) {
  const files = new Map([
    ["/lanes/undercurrent-lead.state", ""],
    [
      "/lanes/handoff/undercurrent-lead.md",
      `## Cockpit\nGoal: An invented goal\nNow: A step\n${line}`,
    ],
    [
      "/repo/infra/environments/nonprod/flags/undercurrent.json",
      JSON.stringify({ flags: { "undercurrent.cockpit-lane-publish": true } }),
    ],
  ]);
  const lead = {
    id: "t1",
    name: "undercurrent-lead",
    state: "live" as const,
    labels: {},
    cwd: "/",
  };
  const dispatched: string[] = [];
  const run = async (_command: string, args: readonly string[]) => {
    if (args[1]?.startsWith("repos/")) {
      const on = files.get(
        "/repo/infra/environments/nonprod/flags/undercurrent.json",
      )!;
      return { code: 0, stdout: on, stderr: "" };
    }
    if (args[0] === "api") {
      const empty = { nodes: [] };
      const data = { repository: { open: empty, merged: empty } };
      return { code: 0, stdout: JSON.stringify({ data }), stderr: "" };
    }
    if (args[0] === "workflow") {
      dispatched.push(args.join(" "));
    }
    if (args[0]?.endsWith("check-factory-redaction.mjs")) {
      const found = check.run(args.slice(1), (path: string) => files.get(path));
      return { code: found.code, stdout: "", stderr: found.lines.join("\n") };
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  const input: LanePublishInput = {
    fs: {
      readFile: async (path) => files.get(path)!,
      writeFile: async (path, text) => void files.set(path, text),
      createFile: async (path, text) => void files.set(path, text),
      readdir: async () => [],
      remove: async (path) => void files.delete(path),
      exists: async (path) => files.has(path),
      mtimeMs: async () => 0,
    },
    runner: { run },
    clock: { now: () => new Date(0), sleep: async () => undefined },
    terminals: {
      list: async () => [lead, { ...lead, id: "t2", name, parent: "t1" }],
      get: async () => lead,
    },
    sessionOf: async () => ({
      role: "writer",
      terminal: "t2",
      createdAt: "2026-03-04T00:00:00Z",
    }),
    root: "/repo",
    env: { HOME: "/host" },
    lanesDir: "/lanes",
    dryRun: false,
    ...more,
  };
  return { publish: () => lanePublishOf(input), dispatched };
}

describe("the name of a writer session under the lead", () => {
  it.each(NAMES)(
    "stops the post for a name that holds %s",
    async (_kind, name) => {
      const lane = posting(name);

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [
          "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit`, a pull title or a terminal name:\n$.writers[0].name\n",
        ],
      });
      expect(lane.dispatched).toEqual([]);
    },
  );

  it("is posted when it is an invented writer name", async () => {
    const lane = posting("writer-one");

    expect((await lane.publish()).ok).toBe(true);
    expect(lane.dispatched).toHaveLength(1);
  });
});

describe("the name of a terminal that a Writer line names and another lead started", () => {
  const named = (name: string) => {
    const terminal = {
      id: "t2",
      name,
      parent: "another-lead",
      state: "live" as const,
      labels: {},
      cwd: "/",
      createdMs: 0,
    };
    return posting(name, `Writer ${name}`, {
      terminals: { list: async () => [terminal], get: async () => terminal },
      sessionOf: async () => undefined,
    });
  };

  it.each(NAMES)(
    "stops the post for a name that holds %s",
    async (_kind, name) => {
      const lane = named(name);

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [
          "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit`, a pull title or a terminal name:\n$.writers[0].name\n",
        ],
      });
      expect(lane.dispatched).toEqual([]);
    },
  );

  it("is posted when it is an invented writer name", async () => {
    const lane = named("writer-far");

    expect((await lane.publish()).ok).toBe(true);
    expect(lane.dispatched[0]).toContain('"name":"writer-far"');
  });
});

describe("the name of the lane in a post", () => {
  it("is undercurrent whatever an input field says", async () => {
    const other = "other-lane";
    const lane = posting("writer-one", "Now: A step", {
      name: other,
      lane: other,
    });

    await lane.publish();

    expect(lane.dispatched).toHaveLength(1);
    expect(lane.dispatched[0]).toContain('"name":"undercurrent"');
    expect(lane.dispatched[0]).not.toContain(other);
  });

  it.each(["Name: other-lane", "Lane: other-lane"])(
    "cannot be set by the handoff line %j, which stops the post",
    async (line) => {
      const lane = posting("writer-one", line);

      expect((await lane.publish()).ok).toBe(false);
      expect(lane.dispatched).toEqual([]);
    },
  );
});

describe("a Cockpit line that holds a widened form", () => {
  const [first, last] = fullName.split(" ") as [string, string];

  it.each([
    ["a name form", `${last}, ${first}`],
    ["a token form", ["xo", "xb-", "a1".repeat(4)].join("")],
  ])(
    "is named by its pointer only and stops the post for %s",
    async (_kind, value) => {
      const lane = posting("writer-one", `Blocker: Waits on ${value}`);

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [
          "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit`, a pull title or a terminal name:\n$.blockers[0].text\n",
        ],
      });
      expect(lane.dispatched).toEqual([]);
    },
  );
});
