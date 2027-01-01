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
  ["the owner handle", handle, "owner name or secret"],
  [
    "the owner full name",
    fullName.replaceAll(" ", "-"),
    "owner name or secret",
  ],
  [
    "an email address",
    ["someone", "example.test"].join("@"),
    "path or address",
  ],
  ["a /home path", "/home/invented", "path or address"],
  [
    "a token shape",
    ["gh", "p_", "a".repeat(20)].join(""),
    "owner name or secret",
  ],
] as const;

const PULL = "https://github.com/corekraft/kore/pull/11";

function githubAnswer(title: string) {
  const pull = {
    title,
    url: PULL,
    headRefName: "undercurrent-lead",
    isCrossRepository: false,
    commits: { nodes: [] },
  };
  const open = { nodes: title === "" ? [] : [pull] };
  const data = { repository: { open, merged: { nodes: [] } } };
  return { code: 0, stdout: JSON.stringify({ data }), stderr: "" };
}

function runnerOf(
  files: Map<string, string>,
  title: string,
  dispatched: string[],
  runs: unknown[],
) {
  return async (_command: string, args: readonly string[]) => {
    if (args[1]?.startsWith("repos/")) {
      const on = files.get(
        "/repo/infra/environments/nonprod/flags/undercurrent.json",
      )!;
      return { code: 0, stdout: on, stderr: "" };
    }
    if (args[0] === "api") {
      return githubAnswer(title);
    }
    if (args[0] === "run" && args[1] === "list") {
      return { code: 0, stdout: JSON.stringify(runs), stderr: "" };
    }
    if (args[0] === "run" && args[1] === "view") {
      return {
        code: 0,
        stdout: "The ingest API answered with status 202.",
        stderr: "",
      };
    }
    if (args[0] === "workflow") {
      dispatched.push(args.join(" "));
      runs.unshift({
        databaseId: 101,
        status: "completed",
        conclusion: "success",
        url: "https://github.com/corekraft/kore/actions/runs/101",
        displayTitle: "cockpit-lane-post undercurrent",
        createdAt: new Date(0).toISOString(),
      });
    }
    if (args[0]?.endsWith("check-factory-redaction.mjs")) {
      const found = check.run(args.slice(1), (path: string) => files.get(path));
      return { code: found.code, stdout: "", stderr: found.lines.join("\n") };
    }
    return { code: 0, stdout: "", stderr: "" };
  };
}

function posting(name: string, line = "Now: A step", more = {}, title = "") {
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
  const runs: unknown[] = [];
  const run = runnerOf(files, title, dispatched, runs);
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

const UNCLEAN =
  "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit` or a terminal name. Remove a token, an owner name, an email address, a network address or a file path, and reword a word that starts with / or a web address that is not an allowed link of https://github.com/corekraft/kore/. Then run the command again:\n";

describe("the name of a writer session under the lead", () => {
  it.each(NAMES)(
    "stops the post for a name that holds %s",
    async (_kind, name, rule) => {
      const lane = posting(name);

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [`${UNCLEAN}$.writers[0].name: ${rule} rule\n`],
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
    async (_kind, name, rule) => {
      const lane = named(name);

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [`${UNCLEAN}$.writers[0].name: ${rule} rule\n`],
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

describe("a Cockpit line that the rules take", () => {
  it.each([
    "work 24/7 and/or wait",
    "read https://github.com/corekraft/kore/pull/11",
    "read (https://github.com/corekraft/kore/issues/7), then wait",
  ])("is posted as %j", async (text) => {
    const lane = posting("writer-one", `Blocker: ${text}`);

    expect((await lane.publish()).ok).toBe(true);
    expect(lane.dispatched[0]).toContain(text);
  });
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
        stderr: [`${UNCLEAN}$.blockers[0].text: owner name or secret rule\n`],
      });
      expect(lane.dispatched).toEqual([]);
    },
  );
});

describe("a pull title that a rule refuses", () => {
  it.each([
    ["fix: the /invented route", "path or address"],
    ["see infra/plans/invented.md", "path or address"],
    [`fix: a change for ${handle}`, "owner name or secret"],
    [`chore: drop the ${["gh", "p_"].join("")} prefix`, "owner name or secret"],
  ])(
    "does not stop the post of %j, which holds its number instead",
    async (title, rule) => {
      const lane = posting("writer-one", "Now: A step", {}, title);

      expect(await lane.publish()).toMatchObject({
        ok: true,
        stderr: [
          `The title of ${PULL} breaks the ${rule} rule. The record holds \`#11: title not shown\` in its place. Change that title to show it.\n`,
        ],
      });
      expect(lane.dispatched[0]).toContain('"title":"#11: title not shown"');
      expect(lane.dispatched[0]).not.toContain(title);
    },
  );

  it("does not let a refused line of the lane itself be posted", async () => {
    const line = "Blocker: read [/invented]";
    const lane = posting("writer-one", line, {}, "fix: the /invented route");

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [`${UNCLEAN}$.blockers[0].text: path or address rule\n`],
    });
    expect(lane.dispatched).toEqual([]);
  });
});
