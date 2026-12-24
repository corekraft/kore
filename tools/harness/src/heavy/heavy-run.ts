import { resolve } from "node:path";
import {
  EXIT_NOT_RUN,
  EXIT_REFUSED,
  EXIT_USAGE,
  HELD_MARK,
  HEAVY_LOCK_NAME,
  HEAVY_LOCK_WAIT_SECONDS,
  expansionRefusal,
  joinWords,
  wrapperRefusal,
} from "./heavy-run-rules.js";

export interface Judgement {
  action: "allow" | "warn" | "block";
  message: string;
}

export type LockOutcome =
  { started: true; code: number } | { started: false; reason: string };

export interface LockRequest {
  argv: readonly string[];
  lockPath: string;
  waitSeconds: number;
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
}

export type RunnerMode = "audit" | "enforce";

export interface RunnerModes {
  nestedRun: RunnerMode;
  lockFolder: RunnerMode;
  wrapper: RunnerMode;
}

export const RUNNER_MODES: RunnerModes = {
  nestedRun: "enforce",
  lockFolder: "enforce",
  wrapper: "audit",
};

export interface HeavyRunDeps {
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  cwd: string;
  lockFolder: string;
  modes?: RunnerModes;
  judge(command: string): Promise<Judgement>;
  canonical(path: string): string;
  takeLock(request: LockRequest): Promise<LockOutcome>;
  stderr(text: string): void;
}

const USAGE =
  "No command follows `--`. Run `harness harness heavy-run -- <command> [arguments]`, " +
  "for example `harness harness heavy-run -- mise run test-related <files>`.\n";

const NESTED =
  "this command already runs under the heavy lock. Run the nested command directly, without `harness harness heavy-run --`.";

const AUDIT_NESTED =
  "a heavy run nested under the heavy lock asks for the lock again, which waits for the lock it already holds.";

const AUDIT_LOCK_FOLDER =
  "an argument names the heavy lock folder, so the command could move or delete the lock. The command still runs.";

const AUDIT_EXPANSION =
  "an argument has a shell expansion, so the check cannot see the word it becomes. The runner cannot see quotes, so it cannot tell a quoted literal from an open one. The command still runs.";

function gate(
  deps: HeavyRunDeps,
  mode: RunnerMode,
  kind: string,
  reason: string,
  auditText = reason,
): number | undefined {
  if (mode === "enforce") {
    deps.stderr(`Not run: ${reason}\n`);
    return EXIT_REFUSED;
  }
  deps.stderr(`[heavy-run:audit runner ${kind}] ${auditText}\n`);
  return undefined;
}

function namesLockFolder(
  word: string,
  deps: HeavyRunDeps,
  folder: string,
): boolean {
  const full = deps.canonical(resolve(deps.cwd, word));
  return full === folder || full.startsWith(`${folder}/`);
}

function shapeGate(
  argv: readonly string[],
  deps: HeavyRunDeps,
  modes: RunnerModes,
): number | undefined {
  if (deps.env[HELD_MARK] !== undefined) {
    return gate(deps, modes.nestedRun, "nested", NESTED, AUDIT_NESTED);
  }
  const wrapper = wrapperRefusal(argv);
  if (wrapper !== undefined) {
    return gate(deps, modes.wrapper, "wrapper", wrapper);
  }
  const expansion = expansionRefusal(argv);
  if (expansion !== undefined) {
    return gate(deps, "audit", "expansion", expansion, AUDIT_EXPANSION);
  }
  return undefined;
}

function lockFolderGate(
  argv: readonly string[],
  deps: HeavyRunDeps,
  modes: RunnerModes,
): number | undefined {
  const folder = deps.canonical(deps.lockFolder);
  const named = argv.find((word) => namesLockFolder(word, deps, folder));
  if (named === undefined) {
    return undefined;
  }
  return gate(
    deps,
    modes.lockFolder,
    "lock folder",
    `\`${named}\` names the heavy lock folder, so the command could move or delete the lock. Instead, run the command without naming that folder.`,
    AUDIT_LOCK_FOLDER,
  );
}

export async function runUnderLock(
  argv: readonly string[],
  deps: HeavyRunDeps,
): Promise<number> {
  if (argv.length === 0) {
    deps.stderr(USAGE);
    return EXIT_USAGE;
  }
  const modes = deps.modes ?? RUNNER_MODES;
  const shape = shapeGate(argv, deps, modes);
  if (shape !== undefined) {
    return shape;
  }
  const named = lockFolderGate(argv, deps, modes);
  if (named !== undefined) {
    return named;
  }
  const judgement = await deps.judge(joinWords(argv));
  if (judgement.action === "block") {
    deps.stderr(`Not run: ${judgement.message}\n`);
    return EXIT_REFUSED;
  }
  if (judgement.action === "warn") {
    deps.stderr(`${judgement.message}\n`);
  }
  const outcome = await deps.takeLock({
    argv,
    lockPath: `${deps.lockFolder}/${HEAVY_LOCK_NAME}`,
    waitSeconds: HEAVY_LOCK_WAIT_SECONDS,
    cwd: deps.cwd,
    env: { ...deps.env, [HELD_MARK]: "1" },
  });
  if (!outcome.started) {
    deps.stderr(`Not run: ${outcome.reason}.\n`);
    return EXIT_NOT_RUN;
  }
  return outcome.code;
}
