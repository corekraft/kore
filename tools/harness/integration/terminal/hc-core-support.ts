import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  ProcessLineStream,
  ProcessRunner,
  type LineStream,
  type Runner,
  type RunResult,
} from "../../src/runtime/index.js";
import { HcTerminals, type Terminals } from "../../src/terminal/index.js";

const CANNOT_START = 127;

export const SKIP_REASON =
  "SKIPPED, NOT RUN: hc is not on PATH, so the hc integration gate did not run on this host; it runs on hosts with the pinned hc 0.1.23 (docs/operations/hc-pin.md)";

export async function hcMissingReason(): Promise<string | undefined> {
  const probe = await new ProcessRunner().run("hc", ["--version"], {
    env: { PATH: process.env.PATH ?? "" },
  });
  return probe.code === CANNOT_START ? SKIP_REASON : undefined;
}

export interface ScratchCore {
  readonly session: string;
  readonly dir: string;
  readonly env: Readonly<Record<string, string>>;
  readonly runner: Runner;
  readonly terminals: Terminals;
  hc(args: readonly string[]): Promise<RunResult>;
  reset(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  dispose(): Promise<void>;
}

async function environmentUnder(root: string, session: string) {
  for (const sub of [
    "home",
    "config",
    "state",
    "data",
    "cache",
    "run",
    "work",
  ]) {
    await mkdir(join(root, sub));
  }
  return {
    PATH: process.env.PATH ?? "",
    HOME: join(root, "home"),
    HC_SESSION: session,
    XDG_CONFIG_HOME: join(root, "config"),
    XDG_STATE_HOME: join(root, "state"),
    XDG_DATA_HOME: join(root, "data"),
    XDG_CACHE_HOME: join(root, "cache"),
    XDG_RUNTIME_DIR: join(root, "run"),
  } satisfies Record<string, string>;
}

async function holderOf(hc: ScratchCore["hc"]): Promise<number | undefined> {
  const status = await hc(["server", "status", "--json"]);
  const holder = (
    JSON.parse(status.stdout || "{}") as { holder?: { pid?: number } | null }
  ).holder;
  return holder?.pid;
}

function stillRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function holderGone(pid: number): Promise<boolean> {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!stillRunning(pid)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

async function resetUnder(hc: ScratchCore["hc"]): Promise<void> {
  const listed = await hc(["ls", "--json", "--all"]);
  const all = JSON.parse(listed.stdout || "{}") as {
    terminals?: { address: string; state: string }[];
  };
  for (const terminal of all.terminals ?? []) {
    if (terminal.state === "live") {
      await hc(["kill", "--json", terminal.address]);
    }
    await hc(["rm", "--json", terminal.address]);
  }
}

async function stopUnder(
  hc: ScratchCore["hc"],
  session: string,
  holder: number | undefined,
): Promise<void> {
  const stopped = await hc(["server", "stop", "--json"]);
  if (stopped.code !== 0) {
    throw new Error(
      "hc server stop under " +
        session +
        " exited " +
        stopped.code +
        ": " +
        stopped.stderr +
        stopped.stdout,
    );
  }
  if (holder !== undefined && !(await holderGone(holder))) {
    throw new Error(
      "holder pid " +
        holder +
        " is still running after hc server stop under " +
        session,
    );
  }
}

export async function scratchCore(): Promise<ScratchCore> {
  const root = await mkdtemp("/tmp/kore-hc-");
  const session = "kore-it-" + randomBytes(4).toString("hex");
  const dir = join(root, "work");
  const env = await environmentUnder(root, session);
  const runner: Runner = {
    run: (command, args, options = {}) =>
      new ProcessRunner().run(command, args, { ...options, env }),
  };
  const lines: LineStream = {
    lines: (command, args, options = {}) =>
      new ProcessLineStream().lines(command, args, { ...options, env }),
  };
  const terminals = new HcTerminals({ runner, env: {}, lines });
  let started = false;

  const hc = (args: readonly string[]) => runner.run("hc", [...args]);

  return {
    session,
    dir,
    env,
    runner,
    terminals,
    hc,
    reset: () => resetUnder(hc),
    async start() {
      const result = await hc(["server", "start", "--json"]);
      if (result.code !== 0) {
        throw new Error(
          "hc server start under " +
            session +
            " failed: " +
            result.stderr +
            result.stdout,
        );
      }
      started = true;
    },
    async stop() {
      if (started) {
        const holder = await holderOf(hc);
        started = false;
        await stopUnder(hc, session, holder);
      }
    },
    async dispose() {
      let failure: unknown;
      const keep = (error: unknown) => {
        failure ??= error;
      };
      try {
        if (started) {
          const holder = await holderOf(hc).catch((error: unknown) => {
            keep(error);
            return undefined;
          });
          await resetUnder(hc).catch(keep);
          started = false;
          await stopUnder(hc, session, holder).catch(keep);
        }
      } finally {
        await rm(root, { recursive: true, force: true });
      }
      if (failure !== undefined) {
        throw failure;
      }
    },
  };
}
