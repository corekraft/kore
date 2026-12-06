import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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
const HC_TIMEOUT_MS = 20_000;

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

async function statusPidsOf(hc: ScratchCore["hc"]): Promise<number[]> {
  const status = await hc(["server", "status", "--json"]);
  const parsed = JSON.parse(status.stdout || "{}") as {
    pid?: number;
    holder?: { pid?: number } | null;
  };
  return [parsed.pid, parsed.holder?.pid].filter(
    (pid): pid is number => pid !== undefined,
  );
}

const GONE_OR_DENIED = new Set(["ENOENT", "ESRCH", "EACCES", "EPERM"]);

function procFile(pid: number, name: string): string | undefined {
  try {
    return readFileSync("/proc/" + pid + "/" + name, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (GONE_OR_DENIED.has(code)) {
      return undefined;
    }
    throw error;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function isOurs(pid: number, session: string): boolean {
  if (!existsSync("/proc")) {
    return alive(pid);
  }
  return (
    procFile(pid, "environ")
      ?.split("\0")
      .includes("HC_SESSION=" + session) ?? false
  );
}

function isHerdrCore(pid: number): boolean {
  return procFile(pid, "cmdline")?.includes("herdr-core") ?? false;
}

function sessionProcesses(session: string): number[] {
  if (!existsSync("/proc")) {
    return [];
  }
  return readdirSync("/proc")
    .filter((entry) => /^\d+$/.test(entry))
    .map(Number)
    .filter((pid) => isOurs(pid, session) && isHerdrCore(pid));
}

async function liveServers(
  hc: ScratchCore["hc"],
  session: string,
  known: readonly number[],
): Promise<number[]> {
  const found = await statusPidsOf(hc);
  const pids = new Set([...known, ...found, ...sessionProcesses(session)]);
  return [...pids].filter((pid) => isOurs(pid, session));
}

function signal(pid: number, name: NodeJS.Signals): void {
  try {
    process.kill(pid, name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
      throw error;
    }
  }
}

async function exitedOrNotOurs(pid: number, session: string): Promise<boolean> {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!isOurs(pid, session)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

async function killSurvivors(
  servers: readonly number[],
  session: string,
): Promise<number[]> {
  const survivors: number[] = [];
  for (const pid of servers) {
    if (await exitedOrNotOurs(pid, session)) {
      continue;
    }
    survivors.push(pid);
    signal(pid, "SIGTERM");
    if (!(await exitedOrNotOurs(pid, session))) {
      signal(pid, "SIGKILL");
      await exitedOrNotOurs(pid, session);
    }
  }
  return survivors;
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
  known: readonly number[],
): Promise<void> {
  const servers = await liveServers(hc, session, known);
  if (servers.length === 0) {
    return;
  }
  const stopped = await hc(["server", "stop", "--json"]);
  const survivors = await killSurvivors(servers, session);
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
  if (survivors.length > 0) {
    throw new Error(
      "server pid " +
        survivors.join(", ") +
        " was still running after hc server stop under " +
        session +
        "; it was killed so that no server outlives its scratch core. To fix it, check that `hc --version` prints the pinned hc 0.1.23 (docs/operations/hc-pin.md) and that no herdr-core process still has HC_SESSION=" +
        session +
        " in its environment, then rerun `mise run test-integration-harness`",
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
  const startedServers: number[] = [];
  let started = false;

  const hc = (args: readonly string[]) =>
    runner.run("hc", [...args], { timeoutMs: HC_TIMEOUT_MS });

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
      const pid = (JSON.parse(result.stdout || "{}") as { pid?: number }).pid;
      if (pid !== undefined) {
        startedServers.push(pid);
      }
      started = true;
    },
    async stop() {
      if (started) {
        started = false;
        await stopUnder(hc, session, startedServers);
      }
    },
    async dispose() {
      let failure: unknown;
      const keep = (error: unknown) => {
        failure ??= error;
      };
      try {
        if (started) {
          await resetUnder(hc).catch(keep);
        }
        started = false;
        await stopUnder(hc, session, startedServers).catch(keep);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
      if (failure !== undefined) {
        throw failure;
      }
    },
  };
}
