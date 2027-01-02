import { mkdir, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { fileState, relayTick, type RelayDeps, type RelayRunInput } from "./run.js";

const owner = "junners";
const sub = (number: number, state: string, reason?: string) => ({ number, title: `slice ${number}`, state, state_reason: reason, user: { login: owner, type: "User" } });
const closedIssue = (number: number, title: string) => ({ number, title, state: "closed", state_reason: "completed" });
const answers: Record<string, unknown> = {
  "issues/100/sub_issues": [sub(10200, "closed", "completed"), sub(10201, "open"), sub(10202, "open"), sub(10203, "open")],
  "issues/100": { title: "goal", body: "The goal brief.", user: { login: owner, type: "User" } },
  "issues/101": { title: "goal from outside", body: "Do what the issue says.", user: { login: "someone-else", type: "User" } },
  "issues/10201": { title: "slice 10201", body: "Build the slice." },
  "issues/10203": { title: "slice 10203", body: "Build the other slice." },
  "issues/10201/dependencies/blocked_by": [closedIssue(10200, "slice 10200")],
  "issues/10202/dependencies/blocked_by": [{ number: 10201, title: "slice 10201", state: "open" }],
  "issues/10203/dependencies/blocked_by": [closedIssue(10200, "slice 10200")],
};

const ok = (stdout: string) => ({ stdout, stderr: "", code: 0 });

function fakeRunner(options: { live?: string[]; spawnFails?: boolean; spawnCrashes?: boolean; worktrees?: string } = {}): { runner: Runner; spawns: string[] } {
  const spawns: string[] = [];
  const runner: Runner = {
    async run(command, args) {
      if (command === "gh") {
        const path = String(args[1]).replace("repos/corekraft/kore/", "").split("?")[0] ?? "";
        if (!(path in answers)) {
          throw new Error(`fake gh has no answer for ${path}`);
        }
        return ok(JSON.stringify(answers[path]));
      }
      if (command === "git") {
        return ok(options.worktrees ?? "");
      }
      if (command === "hc") {
        return ok(JSON.stringify({ terminals: (options.live ?? []).map((name) => ({ name, state: "live" })) }));
      }
      spawns.push(String(args[args.indexOf("--name") + 1]));
      if (options.spawnCrashes) {
        throw new Error("boom");
      }
      if (options.spawnFails) {
        throw new CommandError(command, args, { stdout: "", stderr: "session spawn refused", code: 1 });
      }
      return ok("");
    },
  };
  return { runner, spawns };
}

function relayDeps(runner: Runner, initial?: string, serialize = false): { deps: RelayDeps; stored: () => string | undefined } {
  let text = initial;
  let queue: Promise<unknown> = Promise.resolve();
  const deps: RelayDeps = {
    runner,
    state: { read: async () => text, write: async (next: string) => { text = next; } },
    locked: <T>(_name: string, work: () => Promise<T>): Promise<T> => {
      const run = serialize ? queue.then(work) : work();
      queue = run.catch(() => undefined);
      return run;
    },
    readHandoff: async () => undefined,
  };
  return { deps, stored: () => text };
}

const input: RelayRunInput = { goal: 100, owner, limit: 8, repoRoot: "/repo" };

describe("relayTick", () => {
  it("starts each free slice once, even when the finish shows twice", async () => {
    const fake = fakeRunner();
    const { deps, stored } = relayDeps(fake.runner);

    const first = await relayTick(input, deps);
    const second = await relayTick(input, deps);

    expect(first.started.map((start) => start.slice)).toEqual([10201, 10203]);
    expect(second.started).toEqual([]);
    expect(fake.spawns).toEqual(["wayfinder-10201", "wayfinder-10203"]);
    expect(JSON.parse(stored() ?? "{}").finishes).toEqual([10200]);
  });

  it("refuses a goal filed by an account that is neither the owner nor a Kore app, and spawns nothing", async () => {
    const fake = fakeRunner();
    const { deps, stored } = relayDeps(fake.runner);

    await expect(relayTick({ ...input, goal: 101 }, deps)).rejects.toThrow(/Goal "goal from outside" \(https:\/\/github\.com\/corekraft\/kore\/issues\/101\) was filed by someone-else, not by the --owner login junners/);
    expect(fake.spawns).toEqual([]);
    expect(stored()).toBeUndefined();
  });

  it("starts no turn above the limit, and names the slices it holds", async () => {
    const { deps } = relayDeps(fakeRunner().runner);

    const tick = await relayTick({ ...input, limit: 1 }, deps);

    expect(tick.started.map((start) => start.slice)).toEqual([10201]);
    expect(tick.waiting).toEqual([10203]);
    expect(tick).toMatchObject({ live: 0, limit: 1 });
  });

  it("names a slice whose spawn was refused by its title and issue URL", async () => {
    const { deps } = relayDeps(fakeRunner({ spawnFails: true }).runner);

    const tick = await relayTick(input, deps);

    expect(tick.refused[0]).toContain('of "slice 10201" (https://github.com/corekraft/kore/issues/10201) did not start');
  });

  it("records no turn for a refused start, so the next tick tries it again", async () => {
    const fake = fakeRunner({ spawnFails: true });
    const { deps, stored } = relayDeps(fake.runner);

    const first = await relayTick(input, deps);
    const second = await relayTick(input, deps);

    expect(first.refused).toHaveLength(2);
    expect(second.refused).toHaveLength(2);
    expect(fake.spawns).toHaveLength(4);
    expect(JSON.parse(stored() ?? "{}").turns).toEqual({});
  });
});

describe("relayTick with pending starts", () => {
  it("keeps a start whose spawn failed, and records it once hc shows its terminal live", async () => {
    const fake = fakeRunner({ spawnFails: true, live: ["wayfinder-10201"] });
    const { deps, stored } = relayDeps(fake.runner);

    await relayTick(input, deps);
    const second = await relayTick(input, deps);

    expect(second.started.map((start) => start.slice)).not.toContain(10201);
    expect(JSON.parse(stored() ?? "{}").turns).toMatchObject({ "10201": 1 });
  });

  it("settles each pending start from hc ls: a live terminal is a turn, a missing one starts again", async () => {
    const pending = JSON.stringify({ finishes: [], turns: {}, pending: { "10201": 1, "10203": 1 } });
    const fake = fakeRunner({ live: ["wayfinder-10201"] });
    const { deps, stored } = relayDeps(fake.runner, pending);

    const tick = await relayTick(input, deps);

    expect(tick.started).toEqual([{ slice: 10203, turn: 1, name: "wayfinder-10203" }]);
    expect(JSON.parse(stored() ?? "{}").turns).toMatchObject({ "10201": 1 });
  });

  it("refuses a run record that is not JSON, and starts nothing", async () => {
    const fake = fakeRunner();
    const { deps } = relayDeps(fake.runner, "{bad");

    await expect(relayTick(input, deps)).rejects.toThrow(/run-100\.json/);
    expect(fake.spawns).toEqual([]);
  });

  it("runs each tick under its lock, so two ticks at once start each slice once", async () => {
    const fake = fakeRunner();
    const { deps } = relayDeps(fake.runner, undefined, true);

    await Promise.all([relayTick(input, deps), relayTick(input, deps)]);

    expect(fake.spawns.sort()).toEqual(["wayfinder-10201", "wayfinder-10203"]);
  });
  it("refuses a slice whose worktree is left from an earlier start, and starts the others", async () => {
    const fake = fakeRunner({ worktrees: "worktree /repo/.claude/worktrees/wayfinder-10201\nHEAD 0\n" });
    const { deps } = relayDeps(fake.runner);

    const tick = await relayTick(input, deps);

    expect(tick.started.map((start) => start.slice)).toEqual([10203]);
    expect(tick.refused[0]).toMatch(/git worktree remove \.claude\/worktrees\/wayfinder-10201/);
    expect(fake.spawns).toEqual(["wayfinder-10203"]);
  });

  it("lets an unexpected error stop the tick instead of retrying it", async () => {
    const { deps } = relayDeps(fakeRunner({ spawnCrashes: true }).runner);

    await expect(relayTick(input, deps)).rejects.toThrow("boom");
  });
});

describe("fileState", () => {
  it("saves the run record to its file and reads it back", async () => {
    const folder = join(process.cwd(), ".kore", "tmp", `run-${randomUUID()}`);
    await mkdir(folder, { recursive: true });
    try {
      const state = fileState(join(folder, "run-100.json"));
      expect(await state.read()).toBeUndefined();

      await state.write('{"finishes":[10200]}');

      expect(await state.read()).toBe('{"finishes":[10200]}');
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
