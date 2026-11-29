// Rehearses one flag at the head commit: its tests, its flag-off render against main's, and its flag-on render, then writes the evidence record (plan 18, Step 7; ADR 0194).
import { join } from "node:path";
import { runCommands, type Run } from "../evidence/index.js";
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
  offlineRender,
  RENDER_ENVIRONMENT,
  type OfflineRender,
} from "./offline-render.js";
import {
  EVIDENCE_DIRECTORY,
  recordVerdict,
  type Verdict,
} from "./rehearsal-outcome.js";

/** The built kore CLI the renders run, relative to the repository root. */
const KORE_CLI = `${KORE_DIST}/src/cli/cli.js`;
/** Where a rehearsal's checkouts, render outputs and evidence records live: under .kore, which git ignores. */

export interface RehearseDeps extends GitDeps {
  fs: FileSystem;
}

export interface RehearseRequest {
  /** The flag to rehearse, declared in the flag manifest and applied to local. */
  flag: string;
  /** Each test, run in order in a checkout of the head commit. */
  tests: readonly string[];
  /** The repository root the rehearsal is run from. */
  root: string;
  /** When the rehearsal runs; the record is stamped with it. */
  at: Date;
}

/** The verdict of a rehearsal, with the flag-on render's result beside it. */
export interface RehearseResult extends Verdict {
  onRender: OfflineRender;
}

const NO_TEST =
  "proof rehearse needs at least one --test, the command that runs the flag's tests at the head. Pass --test '<command>' once per test, then rerun.";

/** A flag-file error is a refusal of the rehearsal, never a crash. */
function asProofError(cause: unknown): never {
  if (cause instanceof FlagError) {
    throw new ProofError(cause.message);
  }
  throw cause;
}

/** The flag's entry in the manifest, refused when it is not declared or does not apply to local. */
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

/** The overlay text with the flag on, refused when the flag is not written false there. */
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

/**
 * Every refusal the rehearsal makes before anything runs: no test, an undeclared flag or one that
 * leaves out local, a flag not written false in local's overlay, a kore that is not built,
 * uncommitted changes, or no origin/main. Returns the head, main, and kore's CLI path.
 */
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

/** Runs the tests in the head's checkout, then renders it off and on. The flag is on only in that checkout. */
async function atHead(
  deps: RehearseDeps,
  request: RehearseRequest,
  head: string,
  kore: string,
): Promise<{ runs: Run[]; off: OfflineRender; on: OfflineRender }> {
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
      { checkout: dir, kore, outDir: join(stem, `${flag}-off-${short}`) },
    );
    const overlay = await readOverlay(fs, dir, RENDER_ENVIRONMENT).catch(
      asProofError,
    );
    await fs.writeFile(join(dir, overlay.path), flagOn(overlay, flag));
    const on = await offlineRender(
      { runner, fs },
      { checkout: dir, kore, outDir: join(stem, `${flag}-on-${short}`) },
    );
    return { runs, off, on };
  } finally {
    await uncheckout(deps, root, dir);
  }
}

/** Renders main's charts from a checkout of origin/main, removed again whatever happens. */
async function atMain(
  deps: RehearseDeps,
  request: RehearseRequest,
  main: string,
  kore: string,
): Promise<OfflineRender> {
  const { runner, fs } = deps;
  const { root, flag } = request;
  const stem = join(root, EVIDENCE_DIRECTORY);
  const dir = join(stem, `${flag}-main-${main.slice(0, 12)}`);
  await checkout(deps, root, dir, main, "main");
  try {
    return await offlineRender(
      { runner, fs },
      { checkout: dir, kore, outDir: join(stem, `${flag}-main-render`) },
    );
  } finally {
    await uncheckout(deps, root, dir);
  }
}

/**
 * Rehearses a flag at the head commit. Refuses, before anything runs, a rehearsal with no test,
 * a flag the manifest does not declare or that leaves out local, a flag not written false in
 * local's overlay, uncommitted changes, or a missing kore build or origin/main. Then it runs the
 * tests in a checkout of the head, renders the head with the flag off and on, and renders main,
 * and compares the flag-off render with main's. The record is written only once all of that
 * completed; a failing test or render is in the record and in the failures, not a crash.
 */
export async function rehearseFlag(
  deps: RehearseDeps,
  request: RehearseRequest,
): Promise<RehearseResult> {
  const { fs } = deps;
  const { flag, root, at } = request;
  const { head, main, kore } = await preflight(deps, request);
  const { runs, off, on } = await atHead(deps, request, head, kore);
  if (!off.ok) {
    throw new ProofError(
      `The flag-off render at head ${head.slice(0, 12)} failed, so it cannot be compared with main: ${off.reason}. Nothing was recorded. Fix the render, then rerun the rehearsal.`,
    );
  }
  const mainRender = await atMain(deps, request, main, kore);
  if (!mainRender.ok) {
    throw new ProofError(
      `The render of main ${main.slice(0, 12)} failed, so the flag-off render has nothing to be compared with: ${mainRender.reason}. Nothing was recorded. Fix the render of main, then rerun the rehearsal.`,
    );
  }

  const verdict = await recordVerdict(fs, root, {
    flag,
    head,
    runs,
    off: off.text,
    main: mainRender.text,
    on,
    at,
  });
  return { ...verdict, onRender: on };
}
