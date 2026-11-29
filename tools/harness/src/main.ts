import { statSync } from "node:fs";
import * as net from "node:net";
import { fileURLToPath } from "node:url";
import { domains, run } from "./cli/index.js";
import {
  SERVE_FLAG,
  answerRequest,
  listenForHooks,
  type HookOutput,
  type HookRequest,
} from "./hook/index.js";
import {
  ProcessRunner,
  nodeFileSystem,
  nodeLinks,
  readStdin,
  resolveRoot,
  systemClock,
  systemHostLoad,
  systemIds,
  type CliDeps,
} from "./runtime/index.js";

const stderr = (text: string) => process.stderr.write(text);

/** One call's own parts: the environment, directory and streams it runs with, and the CPU it is charged. */
interface Call {
  env: Readonly<Record<string, string | undefined>>;
  cwd: string;
  stdin: () => Promise<string>;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cpuMs: () => number;
}

/** The CPU milliseconds used since `base`, or since the process started when there is none. */
const cpuMsSince = (base?: NodeJS.CpuUsage): number => {
  const usage = process.cpuUsage(base);
  return (usage.user + usage.system) / 1000;
};

/** The harness's deps for one call: the real adapters, with the call's environment, directory and streams. */
function depsFor(call: Call): CliDeps {
  let root: Promise<string> | undefined;
  return {
    runner: new ProcessRunner(),
    clock: systemClock,
    fs: nodeFileSystem,
    ids: systemIds,
    random: Math.random,
    hostLoad: systemHostLoad,
    links: nodeLinks,
    bundleUrl: import.meta.url,
    // The command table the knowledge check resolves the commands a document names against (plan 17).
    commands: domains,
    env: call.env,
    platform: process.platform,
    cwd: call.cwd,
    stdin: call.stdin,
    root: () =>
      (root ??= resolveRoot(call.env, import.meta.url, (path) =>
        nodeFileSystem.exists(path),
      )),
    stdout: call.stdout,
    stderr: call.stderr,
    cpuMs: call.cpuMs,
  };
}

/** Runs `body` with the process environment set to `env`, then restores it. Requests are answered one at a time, so the swap never overlaps. */
async function withEnvironment<T>(
  env: Readonly<Record<string, string>>,
  body: () => Promise<T>,
): Promise<T> {
  const saved = { ...process.env };
  const clear = () => {
    for (const key of Object.keys(process.env)) {
      delete process.env[key];
    }
  };
  clear();
  Object.assign(process.env, env);
  try {
    return await body();
  } finally {
    clear();
    Object.assign(process.env, saved);
  }
}

/** One cold run: this process is the call, so its CPU is all of its life, start-up included. */
async function coldRun(argv: string[]): Promise<void> {
  process.exitCode = await run(
    argv,
    depsFor({
      env: process.env,
      cwd: process.cwd(),
      stdin: () => readStdin(process.stdin),
      stdout: (text) => process.stdout.write(text),
      stderr,
      cpuMs: () => cpuMsSince(),
    }),
  );
}

/** The bundle's fingerprint: its modification time and size, so a rebuild shows. */
function fingerprint(): string {
  const stat = statSync(fileURLToPath(import.meta.url));
  return `${stat.mtimeMs}:${stat.size}`;
}

/** Runs one served request as a cold run would, and returns what it printed. */
async function execute(request: HookRequest): Promise<HookOutput> {
  const stdout: string[] = [];
  const errors: string[] = [];
  const base = process.cpuUsage();
  const code = await withEnvironment(request.env, () =>
    run(
      request.argv,
      depsFor({
        env: request.env,
        cwd: request.cwd,
        stdin: () => Promise.resolve(request.stdin),
        stdout: (text) => stdout.push(text),
        stderr: (text) => errors.push(text),
        // The call is charged the client's CPU so far too, so it matches a cold run, which starts with the process (#2354).
        cpuMs: () => cpuMsSince(base) + (request.clientMs ?? 0),
      }),
    ),
  );
  return { code, stdout: stdout.join(""), stderr: errors.join("") };
}

/** Serves hook requests on the socket until the bundle is rebuilt. An address already in use means another server holds it: this one stops quietly. */
async function serveHooks(socket: string): Promise<void> {
  const started = fingerprint();
  try {
    await listenForHooks({
      socket,
      net,
      answer: (text) => answerRequest(text, started, { fingerprint, execute }),
    });
  } catch (error) {
    if ((error as { code?: unknown }).code !== "EADDRINUSE") {
      throw error;
    }
  }
}

try {
  const [first, socket] = process.argv.slice(2);
  if (first === SERVE_FLAG && socket !== undefined) {
    await serveHooks(socket);
  } else {
    await coldRun(process.argv.slice(2));
  }
} catch (error) {
  stderr(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
