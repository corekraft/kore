import { describe, expect, it } from "vitest";
import { FakeTerminals } from "../src/terminal/index.js";
import type { FileSystem, RunResult, Runner } from "../src/runtime/index.js";
import { TickCli } from "../src/orchestrator/index.js";
import type { SessionRecord } from "../src/session/index.js";

// Closing a pane through HarnessCli.close (endOnHc, then settleEnded) and reading it back through TickCli: the real
// domains together, over an in-memory registry and terminals. A pane the tick closed must read as closed, and no
// later tick pass may act on it again (#2787, PR #2905 review).

const SESSIONS = "/main/.kore/state/sessions";
const PLANS = "/main/.kore/state/tick-plans";
const NAME = "idea-0042-writer";
const FILE = `${SESSIONS}/${NAME}.json`;

/** The session records as files, read and written the way the registry does. */
function store(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial));
  const fs = {
    readdir: (path: string) =>
      path === SESSIONS
        ? Promise.resolve(
            [...files.keys()]
              .filter((p) => p.startsWith(`${SESSIONS}/`))
              .map((p) => p.slice(SESSIONS.length + 1)),
          )
        : Promise.reject(Object.assign(new Error("gone"), { code: "ENOENT" })),
    readFile: (path: string) => Promise.resolve(files.get(path) ?? ""),
    exists: (path: string) => Promise.resolve(files.has(path)),
  } as unknown as FileSystem;
  const registry = {
    read: (name: string): Promise<SessionRecord | undefined> => {
      const text = files.get(`${SESSIONS}/${name}.json`);
      return Promise.resolve(
        text === undefined ? undefined : (JSON.parse(text) as SessionRecord),
      );
    },
    write: (record: SessionRecord): Promise<void> => {
      files.set(
        `${SESSIONS}/${record.name}.json`,
        `${JSON.stringify(record, null, 2)}\n`,
      );
      return Promise.resolve();
    },
  };
  return { fs, files, registry };
}

describe("a pane closed through HarnessCli reads as closed to the tick", () => {
  it("is 'closed' after close(name), and a later tick pass runs no session wait on it", async () => {
    // The caller's own terminal is t1; the session's terminal is started as its child.
    const terminals = new FakeTerminals({ self: "t1" });
    await terminals.run({ argv: ["claude"], cwd: "/repo" });
    const started = await terminals.run({
      argv: ["claude"],
      cwd: "/repo",
      parent: "t1",
    });
    if ("error" in started) {
      throw new Error(started.error.message);
    }
    // No result yet: the session is still running, so a tick pass that does not read the pane as closed must call
    // `session wait` on it. That call is what the test looks for after close().
    const record = {
      name: NAME,
      terminal: started.id,
    };
    const { fs, files, registry } = store({
      [FILE]: JSON.stringify(record),
    });
    const calls: { command: string; args: string[] }[] = [];
    const runner: Runner = {
      run: (command, args): Promise<RunResult> => {
        calls.push({ command, args: [...args] });
        return Promise.resolve(
          args.includes("wait")
            ? {
                stdout: "",
                stderr: "session is still working",
                code: 1,
              }
            : { stdout: "", stderr: "", code: 0 },
        );
      },
    };
    const tick = new TickCli(
      runner,
      "/repo",
      fs,
      { sessions: SESSIONS, plans: PLANS, checkout: "/repo" },
      {
        registry: registry as never,
        terminals,
        stderr: () => undefined,
        clock: {
          now: () => new Date("2026-12-01T01:00:00.000Z"),
          sleep: () => Promise.resolve(),
        },
      },
    );

    // Before close the tick reads the pane through `session wait`, which reports it still working.
    expect((await tick.panes("0042"))[0]?.state).toBe("running");
    expect(calls.filter((c) => c.args.includes("wait")).length).toBe(1);
    calls.length = 0;

    await tick.close(NAME);

    // A real tick pass after close: it must read the pane as closed without calling session wait on it.
    expect((await tick.panes("0042"))[0]?.state).toBe("closed");
    expect(calls.filter((c) => c.args.includes("wait"))).toEqual([]);
    expect(JSON.parse(files.get(FILE) ?? "{}")).toMatchObject({
      name: NAME,
      closedAt: "2026-12-01T01:00:00.000Z",
    });
  });
});
