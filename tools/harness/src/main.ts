import { statSync } from "node:fs";
import { readFile, readlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { domains, run } from "./cli/index.js";
import {
  SERVE_FLAG,
  answerRequest,
  serveHooks,
  serveIo,
  type HookOutput,
  type HookRequest,
} from "./hook/index.js";
import {
  GitLocationCache,
  ProcessRunner,
  nodeFileSystem,
  nodeLinks,
  processTable,
  readStdin,
  resolveRoot,
  systemClock,
  systemHostLoad,
  systemIds,
  type CliDeps,
} from "./runtime/index.js";

const stderr = (text: string) => process.stderr.write(text);

interface Call {
  env: Readonly<Record<string, string | undefined>>;
  cwd: string;
  stdin: () => Promise<string>;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cpuMs: () => number;
}

const cpuMsSince = (base?: NodeJS.CpuUsage): number => {
  const usage = process.cpuUsage(base);
  return (usage.user + usage.system) / 1000;
};

const runner = new GitLocationCache(new ProcessRunner(), () => process.env);

function depsFor(call: Call): CliDeps {
  let root: Promise<string> | undefined;
  return {
    runner,
    clock: systemClock,
    fs: nodeFileSystem,
    ids: systemIds,
    random: Math.random,
    hostLoad: systemHostLoad,
    links: nodeLinks,
    bundleUrl: import.meta.url,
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

async function coldRun(argv: string[]): Promise<void> {
  process.exitCode = await run(argv, {
    ...depsFor({
      env: process.env,
      cwd: process.cwd(),
      stdin: () => readStdin(process.stdin),
      stdout: (text) => process.stdout.write(text),
      stderr,
      cpuMs: () => cpuMsSince(),
    }),
    processes: processTable({
      platform: process.platform,
      pid: process.pid,
      runner: new ProcessRunner(),
      readFile: (path) => readFile(path, "utf8"),
      readlink: (path) => readlink(path),
    }),
  });
}

function fingerprint(): string {
  const stat = statSync(fileURLToPath(import.meta.url));
  return `${stat.mtimeMs}:${stat.size}`;
}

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
        cpuMs: () => cpuMsSince(base) + (request.clientMs ?? 0),
      }),
    ),
  );
  return { code, stdout: stdout.join(""), stderr: errors.join("") };
}

async function serve(socket: string): Promise<void> {
  const started = fingerprint();
  await serveHooks(socket, {
    ...serveIo(import.meta.url),
    answer: (text) => answerRequest(text, started, { fingerprint, execute }),
  });
}

try {
  const [first, socket] = process.argv.slice(2);
  if (first === SERVE_FLAG && socket !== undefined) {
    await serve(socket);
  } else {
    await coldRun(process.argv.slice(2));
  }
} catch (error) {
  stderr(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
