import { join } from "node:path";
import {
  runCommands,
  type Run,
  type ThrowawayPasswordFor,
} from "../evidence/index.js";
import {
  FlagError,
  readManifest,
  readOverlay,
  withFlagOn,
  type ManifestEntry,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  checkout,
  git,
  gitOut,
  KORE_DIST,
  uncheckout,
  type GitDeps,
} from "./git-checkout.js";
import { ProofError } from "./error.js";
import {
  fetchLocks,
  locksAt,
  offlineRender,
  releaseLocks,
  RENDER_ENVIRONMENT,
  type OfflineRender,
  type RehearsalLocks,
} from "./offline-render.js";
import {
  EVIDENCE_DIRECTORY,
  recordVerdict,
  type Verdict,
} from "./rehearsal-outcome.js";

const KORE_CLI = `${KORE_DIST}/src/cli/cli.js`;

export interface RehearseDeps extends GitDeps {
  fs: FileSystem;
  throwawayPassword?: ThrowawayPasswordFor;
}

const noThrowawayPassword: ThrowawayPasswordFor = () =>
  Promise.resolve(undefined);

export interface RehearseRequest {
  flag: string;
  tests: readonly string[];
  root: string;
  at: Date;
}

export interface RehearseResult extends Verdict {
  onRender: OfflineRender;
  throwawayGiven: boolean;
}

const NO_TEST =
  "proof rehearse needs at least one --test, the command that runs the flag's tests at the head. Pass --test '<command>' once per test, then rerun.";

function asProofError(cause: unknown): never {
  if (cause instanceof FlagError) {
    throw new ProofError(cause.message);
  }
  throw cause;
}

async function declaredFlag(
  fs: FileSystem,
  root: string,
  flag: string,
): Promise<ManifestEntry> {
  const entries = await readManifest(fs, root).catch(asProofError);
  const entry = entries.find((candidate) => candidate.name === flag);
  if (entry === undefined) {
    throw new ProofError(
      `${flag} is not declared in infra/catalog/flags.yaml, so there is no flag to rehearse. Check the flag's name, then rerun.`,
    );
  }
  if (!entry.applies.includes(RENDER_ENVIRONMENT)) {
    throw new ProofError(
      `${flag} applies to ${entry.applies.join(", ") || "no environment"}, which leaves out ${RENDER_ENVIRONMENT}. A rehearsal renders ${RENDER_ENVIRONMENT} only, so it cannot rehearse this flag. Nothing was run.`,
    );
  }
  return entry;
}

function flagOn(overlay: Overlay, flag: string): string {
  try {
    return withFlagOn(overlay, flag);
  } catch (error) {
    if (error instanceof FlagError) {
      throw new ProofError(
        `A rehearsal renders ${flag} off and then on, so it must be written false in ${overlay.path}: ${error.message}`,
      );
    }
    throw error;
  }
}

async function preflight(
  deps: RehearseDeps,
  { flag, tests, root }: RehearseRequest,
): Promise<{ head: string; main: string; kore: string }> {
  const { fs } = deps;
  if (tests.length === 0) {
    throw new ProofError(NO_TEST);
  }
  await declaredFlag(fs, root, flag);
  const overlay = await readOverlay(fs, root, RENDER_ENVIRONMENT).catch(
    asProofError,
  );
  flagOn(overlay, flag);
  const kore = join(root, KORE_CLI);
  if (!(await fs.exists(kore))) {
    throw new ProofError(
      `kore is not built at ${KORE_CLI}, and the rehearsal renders with it. Build it with npm run build in tools/kore, then rerun the rehearsal.`,
    );
  }
  const head = await gitOut(deps, root, ["rev-parse", "HEAD"], "the head");
  const status = await gitOut(
    deps,
    root,
    ["status", "--porcelain"],
    "the working tree",
  );
  if (status !== "") {
    throw new ProofError(
      "The working tree has uncommitted changes, so a rehearsal at the head commit would not test them. Commit or stash them, then rerun the rehearsal.",
    );
  }
  const main = await git(deps, root, ["rev-parse", "origin/main"]).then(
    (done) => {
      if (done.code !== 0) {
        throw new ProofError(
          `origin/main cannot be read, so there is no main to compare with (${done.stderr.trim() || "no output"}). Run git fetch origin main, then rerun the rehearsal.`,
        );
      }
      return done.stdout.trim();
    },
  );
  return { head, main, kore };
}

interface RenderSetup {
  kore: string;
  locks: RehearsalLocks;
  password: string | undefined;
}

async function atHead(
  deps: RehearseDeps,
  request: RehearseRequest,
  head: string,
  setup: RenderSetup,
): Promise<{ runs: Run[]; off: OfflineRender; on: OfflineRender }> {
  const { kore, locks, password } = setup;
  const { runner, fs } = deps;
  const { root, flag, tests } = request;
  const stem = join(root, EVIDENCE_DIRECTORY);
  const short = head.slice(0, 12);
  const dir = join(stem, `${flag}-head-${short}`);
  await checkout(deps, root, dir, head, "head");
  try {
    const runs = await runCommands(runner, dir, tests);
    const off = await offlineRender(
      { runner, fs },
      {
        checkout: dir,
        kore,
        outDir: join(stem, `${flag}-off-${short}`),
        locks,
        commit: head,
        throwawayAdminPassword: password,
      },
    );
    const overlay = await readOverlay(fs, dir, RENDER_ENVIRONMENT).catch(
      asProofError,
    );
    await fs.writeFile(join(dir, overlay.path), flagOn(overlay, flag));
    const on = await offlineRender(
      { runner, fs },
      {
        checkout: dir,
        kore,
        outDir: join(stem, `${flag}-on-${short}`),
        locks,
        commit: head,
        throwawayAdminPassword: password,
      },
    );
    return { runs, off, on };
  } finally {
    await uncheckout(deps, root, dir);
  }
}

async function atMain(
  deps: RehearseDeps,
  request: RehearseRequest,
  main: string,
  setup: RenderSetup,
): Promise<{ first: OfflineRender; again: OfflineRender }> {
  const { kore, locks, password } = setup;
  const { runner, fs } = deps;
  const { root, flag } = request;
  const stem = join(root, EVIDENCE_DIRECTORY);
  const dir = join(stem, `${flag}-main-${main.slice(0, 12)}`);
  await checkout(deps, root, dir, main, "main");
  const renderAs = (name: string): Promise<OfflineRender> =>
    offlineRender(
      { runner, fs },
      {
        checkout: dir,
        kore,
        outDir: join(stem, `${flag}-${name}`),
        locks,
        commit: main,
        throwawayAdminPassword: password,
      },
    );
  try {
    const first = await renderAs("main-render");
    const again = first.ok ? await renderAs("main-render-again") : first;
    return { first, again };
  } finally {
    await uncheckout(deps, root, dir);
  }
}

export async function rehearseFlag(
  deps: RehearseDeps,
  request: RehearseRequest,
): Promise<RehearseResult> {
  const { runner, fs } = deps;
  const { flag, root, at } = request;
  const { head, main, kore } = await preflight(deps, request);
  const locks = locksAt(join(root, EVIDENCE_DIRECTORY), flag, main);
  try {
    await fetchLocks({ runner, fs }, { root, kore, main, locks });
    const password = await (deps.throwawayPassword ?? noThrowawayPassword)(
      runner,
      kore,
    );
    const setup = { kore, locks, password };
    const { runs, off, on } = await atHead(deps, request, head, setup);
    if (!off.ok) {
      throw new ProofError(
        `The flag-off render at head ${head.slice(0, 12)} failed, so it cannot be compared with main: ${off.reason}. Nothing was recorded. Fix the render, then rerun the rehearsal.`,
      );
    }
    const { first: mainRender, again } = await atMain(
      deps,
      request,
      main,
      setup,
    );
    if (!mainRender.ok) {
      throw new ProofError(
        `The render of main ${main.slice(0, 12)} failed, so the flag-off render has nothing to be compared with: ${mainRender.reason}. Nothing was recorded. Fix the render of main, then rerun the rehearsal.`,
      );
    }
    if (!again.ok) {
      throw new ProofError(
        `The second render of main ${main.slice(0, 12)} failed, so the two renders of main cannot show which fields vary between renders: ${again.reason}. Nothing was recorded. Fix the render of main, then rerun the rehearsal.`,
      );
    }

    const verdict = await recordVerdict(fs, root, {
      flag,
      head,
      runs,
      off: off.text,
      main: mainRender.text,
      mainAgain: again.text,
      on,
      at,
    });
    return {
      ...verdict,
      onRender: on,
      throwawayGiven: password !== undefined,
    };
  } finally {
    await releaseLocks({ runner }, locks);
  }
}
