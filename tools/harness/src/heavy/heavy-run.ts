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

export interface HeavyRunDeps {
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  cwd: string;
  lockFolder: string;
  judge(command: string): Promise<Judgement>;
  canonical(path: string): string;
  takeLock(request: LockRequest): Promise<LockOutcome>;
  stderr(text: string): void;
}

const USAGE =
  "No command follows `--`. Run `harness harness heavy-run -- <command> [arguments]`, " +
  "for example `harness harness heavy-run -- mise run test-related <files>`.\n";

function refuse(deps: HeavyRunDeps, reason: string): number {
  deps.stderr(`Not run: ${reason}\n`);
  return EXIT_REFUSED;
}

function namesLockFolder(
  word: string,
  deps: HeavyRunDeps,
  folder: string,
): boolean {
  const full = deps.canonical(resolve(deps.root, word));
  return full === folder || full.startsWith(`${folder}/`);
}

export async function runUnderLock(
  argv: readonly string[],
  deps: HeavyRunDeps,
): Promise<number> {
  if (argv.length === 0) {
    deps.stderr(USAGE);
    return EXIT_USAGE;
  }
  if (deps.env[HELD_MARK] !== undefined) {
    return refuse(
      deps,
      "this command already runs under the heavy lock. Run the nested command directly, without `harness harness heavy-run --`.",
    );
  }
  const shape = wrapperRefusal(argv) ?? expansionRefusal(argv);
  if (shape !== undefined) {
    return refuse(deps, shape);
  }
  const folder = deps.canonical(deps.lockFolder);
  const named = argv.find((word) => namesLockFolder(word, deps, folder));
  if (named !== undefined) {
    return refuse(
      deps,
      `\`${named}\` names the heavy lock folder, so the command could move or delete the lock. Instead, run the command without naming that folder.`,
    );
  }
  const judgement = await deps.judge(joinWords(argv));
  if (judgement.action === "block") {
    return refuse(deps, judgement.message);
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
