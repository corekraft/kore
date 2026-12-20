import type { Dirent } from "node:fs";
import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import {
  koreBuildRefusal,
  koreSourcesRefusal,
} from "./hostname-claims-build.js";

export const KORE_CLI = "tools/kore/dist/src/cli/cli.js";

export interface ClaimRun {
  runner: Runner;
  root: string;
  mainSha: string;
  headSha: string;
  files: readonly ChangedFile[];
}

export async function cliBuilt(root: string): Promise<boolean> {
  try {
    await access(join(root, KORE_CLI));
    return true;
  } catch {
    return false;
  }
}

async function git(
  runner: Runner,
  cwd: string,
  args: readonly string[],
): Promise<string> {
  const done = await runner.run("git", args, { cwd });
  if (done.code !== 0) {
    throw new JudgeError(
      `git ${args[0]} failed in the hostname claim check: ${done.stderr.trim()}. Check that the judge's checkout has an origin remote that the machine can reach, then rerun the precheck.`,
    );
  }
  return done.stdout;
}

async function validateOne(
  runner: Runner,
  scratch: string,
  cli: string,
  environment: string,
  mainSha: string,
): Promise<string[]> {
  const done = await runner.run(
    "node",
    [
      cli,
      "validate",
      "--environment",
      environment,
      "--record-base",
      mainSha,
      "--json",
    ],
    { cwd: scratch },
  );
  if (done.code === 0) {
    return [];
  }
  const messages = done.stderr
    .split("\n")
    .map((line) => line.replace(/^error: /, "").trim())
    .filter((line) => line !== "" && !line.startsWith("warning:"));
  return messages.length > 0
    ? messages
    : [
        `kore validate failed for environment ${environment} with no message: fix it on main, then rerun the precheck`,
      ];
}

async function validateAll(
  runner: Runner,
  scratch: string,
  cli: string,
  environments: readonly string[],
  mainSha: string,
): Promise<Map<string, string[]>> {
  const results = new Map<string, string[]>();
  for (const environment of environments) {
    results.set(
      environment,
      await validateOne(runner, scratch, cli, environment, mainSha),
    );
  }
  return results;
}

async function environmentsIn(scratch: string): Promise<string[]> {
  const directory = join(scratch, "infra/environments");
  let entries: Dirent[] = [];
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async ({ name }) => {
        try {
          await access(join(directory, name, "environment.yaml"));
          return name;
        } catch {
          return undefined;
        }
      }),
  );
  return found.filter((name): name is string => name !== undefined);
}

const pathsOf = (files: readonly ChangedFile[]) => ({
  present: files.filter((f) => !f.deleted).map((f) => f.path),
  removed: files.flatMap((f) => [
    ...(f.deleted ? [f.path] : []),
    ...(f.previousPath === f.path ? [] : [f.previousPath]),
  ]),
});

async function checkOutMain(
  runner: Runner,
  root: string,
  scratch: string,
  mainSha: string,
): Promise<string | undefined> {
  const origin = (
    await git(runner, root, ["remote", "get-url", "origin"])
  ).trim();
  await git(runner, scratch, ["init", "--quiet"]);
  await git(runner, scratch, ["remote", "add", "origin", origin]);
  await git(runner, scratch, [
    "fetch",
    "--quiet",
    "--depth",
    "1",
    "origin",
    mainSha,
  ]);
  await git(runner, scratch, ["checkout", "--quiet", "--detach", "FETCH_HEAD"]);
  return koreSourcesRefusal(runner, root, scratch, mainSha);
}

export async function validateRefusals(run: ClaimRun): Promise<string[]> {
  const { runner, root, mainSha, headSha, files } = run;
  const cli = join(root, KORE_CLI);
  const stale = await koreBuildRefusal(runner, root, KORE_CLI);
  if (stale !== undefined) {
    return [stale];
  }
  const scratch = await mkdtemp(join(tmpdir(), "kore-claims-"));
  try {
    const unlike = await checkOutMain(runner, root, scratch, mainSha);
    if (unlike !== undefined) {
      return [unlike];
    }
    const before = await validateAll(
      runner,
      scratch,
      cli,
      await environmentsIn(scratch),
      mainSha,
    );
    const mainFailures = [...before].flatMap(([environment, messages]) =>
      messages.map(
        (message) =>
          `main fails kore validate in environment ${environment}: ${message}. This pull request cannot pass until main validates again: fix it on main, then rerun the precheck.`,
      ),
    );
    if (mainFailures.length > 0) {
      return mainFailures;
    }
    await git(runner, scratch, [
      "fetch",
      "--quiet",
      "--depth",
      "1",
      "origin",
      headSha,
    ]);
    const changed = pathsOf(files);
    for (const path of changed.removed) {
      await rm(join(scratch, path), { force: true });
    }
    if (changed.present.length > 0) {
      await git(runner, scratch, [
        "checkout",
        headSha,
        "--",
        ...changed.present,
      ]);
    }
    const after = await validateAll(
      runner,
      scratch,
      cli,
      await environmentsIn(scratch),
      mainSha,
    );
    return [...after.values()].flat();
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
