import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { cockpitCommands } from "./cockpit-commands.js";
import { fakeContext } from "./command-support.js";

const FILES: Record<string, string> = {
  "/home/x/lanes/undercurrent-lead.state": "",
  "/home/x/lanes/handoff/undercurrent-lead.md":
    "## Cockpit\nGoal: An invented goal\nNow: An invented step",
  "/other/undercurrent-lead.state": "",
  "/other/handoff/undercurrent-lead.md":
    "## Cockpit\nGoal: A goal from the named folder\nNow: An invented step",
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

const ON = JSON.stringify({
  flags: { "undercurrent.cockpit-lane-publish": true },
});
const FLAGS = "/repo/infra/environments/nonprod/flags/undercurrent.json";
const LOCKS = "/home/x/.kore/locks";

vi.mock("../session/index.js", async (original) => ({
  ...(await original<typeof import("../session/index.js")>()),
  terminalsFor: () => ({
    list: async () => [
      { id: "t1", name: "undercurrent-lead", state: "live" },
      { id: "t2", name: "writer-one", parent: "t1", state: "live" },
    ],
  }),
}));

function context(
  env: Record<string, string>,
  options: Record<string, string | boolean> = { "dry-run": true },
  flags?: string,
) {
  const found = fakeContext({ options });
  found.deps.env = env;
  const files = new Map(Object.entries(FILES));
  if (flags !== undefined) {
    files.set(FLAGS, flags);
  }
  const written: string[] = [];
  const write = async (path: string, text: string) => {
    written.push(path);
    files.set(path, text);
  };
  found.deps.fs = {
    readFile: async (path: string) => files.get(path)!,
    writeFile: write,
    createFile: write,
    readdir: async (directory: string) =>
      [...files.keys()]
        .filter((path) => path.startsWith(`${directory}/`))
        .map((path) => path.slice(directory.length + 1)),
    remove: async (path: string) => void files.delete(path),
    exists: async (path: string) => files.has(path),
    mtimeMs: async () => 0,
  } as unknown as FileSystem;
  const ran: string[] = [];
  let posted = false;
  found.deps.runner = {
    run: async (command, args) => {
      ran.push(`${command} ${args[0]}`);
      if (args[0] === "run" && args[1] === "list") {
        const runs = posted
          ? [
              {
                databaseId: 101,
                status: "completed",
                conclusion: "success",
                url: "https://github.com/corekraft/kore/actions/runs/101",
                displayTitle: "cockpit-lane-post undercurrent",
                createdAt: "2026-03-04T10:00:00.000Z",
              },
            ]
          : [];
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
        posted = true;
        return { code: 0, stdout: "", stderr: "" };
      }
      const empty = { nodes: [] };
      const data = { repository: { open: empty, merged: empty } };
      const main = args[1]?.startsWith("repos/") === true;
      const stdout = main ? (flags ?? "{}") : JSON.stringify({ data });
      return { code: 0, stdout, stderr: "" };
    },
  };
  return { ...found, ran, files, written };
}

const command = cockpitCommands["lane-publish"]!;
const run = (found: ReturnType<typeof context>) => command.run(found.context);

describe("harness cockpit lane-publish", () => {
  it("builds the record from HOME/lanes, the terminals and the session records, with one GitHub query", async () => {
    const found = context({ HOME: "/home/x", KORE_ROOT: "/main" });

    expect([await run(found), found.err()]).toEqual([0, ""]);

    expect(JSON.parse(found.out())).toMatchObject({
      name: "undercurrent",
      writers: [{ name: "writer-one", state: "working" }],
    });
    expect(found.ran.filter((each) => each === "gh api")).toHaveLength(1);
    expect(found.ran).not.toContain("gh workflow");
  });

  it("builds the record from the folder that --lanes-dir names, with no HOME", async () => {
    const found = context(
      { KORE_ROOT: "/main" },
      { "dry-run": true, "lanes-dir": "/other" },
    );

    expect([await run(found), found.err()]).toEqual([0, ""]);

    expect(found.out()).toContain("A goal from the named folder");
  });

  it("refuses to guess the lane folder when HOME is not set and --lanes-dir is not given", async () => {
    const found = context({ KORE_ROOT: "/main" });

    expect(await run(found)).toBe(1);

    expect(found.err()).toBe(
      "HOME is not set. Pass --lanes-dir with the folder that holds the lane files.\n",
    );
    expect(found.ran).toEqual([]);
  });

  it("dispatches nothing while the flag is off, and says how to turn it on", async () => {
    const found = context({ HOME: "/home/x", KORE_ROOT: "/main" }, {});

    expect(await run(found)).toBe(1);

    expect(found.err()).toContain(
      "does not set undercurrent.cockpit-lane-publish to true",
    );
    expect(found.err()).toContain(
      "A flag goes on only after its proof is recorded",
    );
    expect(found.ran).not.toContain("gh workflow");
  });

  it("dispatches once and keeps the time of the post in the host lock folder", async () => {
    const found = context({ HOME: "/home/x", KORE_ROOT: "/main" }, {}, ON);

    expect([await run(found), found.err()]).toEqual([0, ""]);

    expect(found.ran.filter((each) => each === "gh workflow")).toHaveLength(1);
    expect(found.files.has(`${LOCKS}/cockpit-lane-posted-at`)).toBe(true);
    expect(
      [...found.files.keys()].filter((path) => path.includes(".lock.")),
    ).toEqual([]);
  });

  it("says in its help that a post needs the flag, and that the gap holds across hosts", () => {
    expect(command.help.effects.detail).toContain(
      "needs the flag `undercurrent.cockpit-lane-publish` set to true on main and in this checkout",
    );
    expect(command.help.effects.detail).toContain(
      "the 4 minute gap holds across hosts",
    );
  });
});

describe("the --accept-run option of lane-publish", () => {
  it("names the comma-separated form of --accept-run in its help", () => {
    expect(command.help.flags["accept-run"]).toContain("--accept-run");
    expect(command.help.flags["accept-run"]).toContain("comma-separated");
    expect(command.help.flags["accept-run"]).toContain("9,10");
  });

  it("refuses an --accept-run that is not a run id", async () => {
    const found = context(
      { HOME: "/home/x", KORE_ROOT: "/main" },
      { "accept-run": "not-a-run" },
      ON,
    );

    expect(await run(found)).toBe(1);
    expect(found.err()).toContain("--accept-run must be");
    expect(found.ran).not.toContain("gh workflow");
  });

  it.each(["9,", "9,x"])(
    "refuses an --accept-run of %j, and names the comma-separated form",
    async (value) => {
      const found = context(
        { HOME: "/home/x", KORE_ROOT: "/main" },
        { "accept-run": value },
        ON,
      );

      expect(await run(found)).toBe(1);
      expect(found.err()).toContain("comma-separated");
      expect(found.err()).toContain("9,10");
      expect(found.ran).not.toContain("gh workflow");
    },
  );
});
