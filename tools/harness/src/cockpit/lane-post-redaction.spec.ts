import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";

const check = await import(
  pathToFileURL(
    resolve(
      import.meta.dirname,
      "../../../../apps/undercurrent/schema/check-factory-redaction.mjs",
    ),
  ).href
);
const [fullName, handle] = check.OWNER_NAMES as [string, string];

const NAMES = [
  ["the owner handle", handle],
  ["the owner full name", fullName.replaceAll(" ", "-")],
  ["an email address", ["someone", "example.test"].join("@")],
  ["a /home path", "/home/invented"],
  ["a token shape", ["gh", "p_", "a".repeat(20)].join("")],
] as const;

type Source = "a writer session under the lead" | "a Writer line";

function posting(name: string, source: Source) {
  const led = source !== "a Writer line";
  const lines = ["## Cockpit", "Goal: An invented goal", "Now: A step"];
  const files = new Map([
    ["/lanes/undercurrent-lead.state", ""],
    [
      "/lanes/handoff/undercurrent-lead.md",
      [...lines, ...(led ? [] : [`Writer ${name}`])].join("\n"),
    ],
  ]);
  const terminal = {
    id: "t2",
    name,
    state: "live" as const,
    labels: {},
    cwd: "/",
    createdMs: 0,
    ...(led ? { parent: "t1" } : {}),
  };
  const dispatched: string[] = [];
  const run = async (_command: string, args: readonly string[]) => {
    if (args[0] === "api") {
      const empty = { nodes: [] };
      const data = { repository: { open: empty, merged: empty } };
      return { code: 0, stdout: JSON.stringify({ data }), stderr: "" };
    }
    if (args[0] === "workflow") {
      dispatched.push(args.join(" "));
    }
    if (args[0]?.endsWith("check-factory-redaction.mjs")) {
      const found = check.run([args[1]], (path: string) => files.get(path));
      return { code: found.code, stdout: "", stderr: found.lines.join("\n") };
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  const input: LanePublishInput = {
    fs: {
      readFile: async (path) => files.get(path)!,
      writeFile: async (path, text) => void files.set(path, text),
      remove: async (path) => void files.delete(path),
      exists: async (path) => files.has(path),
      mtimeMs: async () => 0,
    },
    runner: { run },
    clock: { now: () => new Date(0), sleep: async () => undefined },
    terminals: {
      list: async () => [
        { ...terminal, id: "t1", name: "undercurrent-lead", parent: "t0" },
        terminal,
      ],
      get: async () => terminal,
    },
    sessionOf: async () =>
      led
        ? { role: "writer", terminal: "t2", createdAt: "2026-03-04T00:00:00Z" }
        : undefined,
    root: "/repo",
    stateRoot: "/main",
    lanesDir: "/lanes",
    dryRun: false,
  };
  return { publish: () => lanePublishOf(input), dispatched };
}

describe.each<Source>(["a writer session under the lead", "a Writer line"])(
  "the name of a writer from %s",
  (source) => {
    it.each(NAMES)(
      "stops the post for a name that holds %s",
      async (_kind, name) => {
        const lane = posting(name, source);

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
      const lane = posting("writer-one", source);

      expect((await lane.publish()).ok).toBe(true);
      expect(lane.dispatched).toHaveLength(1);
    });
  },
);
