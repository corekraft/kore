import { guardHook } from "./guard.js";
import {
  GitLocationCache,
  ProcessRunner,
  nodeFileSystem,
  nodeLinks,
  readStdin,
  resolveRoot,
  systemClock,
  systemHostLoad,
  systemIds,
  type CliDeps,
} from "../runtime/index.js";

const stderr = (text: string) => process.stderr.write(text);

const runner = new GitLocationCache(new ProcessRunner(), () => process.env);

const cpuMsSince = (base?: NodeJS.CpuUsage): number => {
  const usage = process.cpuUsage(base);
  return (usage.user + usage.system) / 1000;
};

function guardDeps(): CliDeps {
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
    commands: { hook: { guard: guardHook } },
    env: process.env,
    platform: process.platform,
    cwd: process.cwd(),
    stdin: () => readStdin(process.stdin),
    root: () =>
      (root ??= resolveRoot(process.env, import.meta.url, (path) =>
        nodeFileSystem.exists(path),
      )),
    stdout: (text) => process.stdout.write(text),
    stderr,
    cpuMs: () => cpuMsSince(),
  };
}

async function runGuard(
  argv: readonly string[],
  deps: CliDeps,
): Promise<number> {
  const [hook, name, ...flags] = argv;
  const onlyStrict = flags.every((flag) => flag === "--strict");
  if (hook !== "hook" || name !== "guard" || !onlyStrict) {
    stderr(
      "harness-guard.mjs runs only `hook guard`, with an optional --strict. Run skills/bin/harness.mjs for any other command.\n",
    );
    return 1;
  }
  return guardHook.run({
    json: false,
    options: { strict: flags.includes("--strict") },
    deps,
  });
}

try {
  process.exitCode = await runGuard(process.argv.slice(2), guardDeps());
} catch (error) {
  stderr(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
