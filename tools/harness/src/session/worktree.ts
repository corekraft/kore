import { join } from "node:path";
import { KORE_CLI, koreBuildRefusal } from "../judge/index.js";
import { mainRoot } from "../runtime/index.js";
import type { CliDeps } from "../runtime/index.js";
import { describeFailure } from "./describe-failure.js";
import { installDependencies } from "./dependency-store.js";
import { dependencyStoreOn } from "./dependency-store-flag.js";
import { nodeLinkTree } from "./link-tree.js";
import { SessionRegistry } from "./registry.js";

export interface Worktree {
  path: string;
  branch: string;
}

const removeCommands = (worktree: Worktree): string =>
  `\`git worktree remove ${worktree.path}\` and \`git branch -D ${worktree.branch}\``;

export const removeHint = (worktree: Worktree): string =>
  `The worktree ${worktree.path} was left behind; remove it with ${removeCommands(worktree)}.`;

const LOST = "lost with its parent";

const WITHOUT_CHECKOUT_HOOK = ["-c", "core.hooksPath=/dev/null"];

async function lostHere(
  deps: CliDeps,
  name: string,
  worktree: Worktree,
): Promise<boolean> {
  const record = await (await SessionRegistry.open(deps)).read(name);
  return (
    record?.result?.outcome === "blocked" &&
    record.result.summary?.startsWith(LOST) === true &&
    record.worktree?.path === worktree.path &&
    record.worktree.branch === worktree.branch
  );
}

async function reuse(
  deps: CliDeps,
  name: string,
  worktree: Worktree,
): Promise<string | undefined> {
  if (!(await lostHere(deps, name, worktree))) {
    return `${worktree.path} already exists and is not the worktree of a session recorded lost with its parent, so it was not reused, recreated or reset. Pick another session name, or remove it yourself once nothing there is needed.`;
  }
  const head = await deps.runner.run(
    "git",
    ["rev-parse", "--abbrev-ref", "HEAD"],
    { cwd: worktree.path },
  );
  if (head.code !== 0) {
    return `Cannot read the branch of the existing worktree ${worktree.path}: ${describeFailure(head)}. It was not reused.`;
  }
  const on = head.stdout.trim();
  return on === worktree.branch
    ? undefined
    : `The existing worktree ${worktree.path} is on ${on}, not ${worktree.branch}, so it was not reused or reset. Check out ${worktree.branch} there, or pass --branch ${on}.`;
}

async function installWithNpm(
  deps: CliDeps,
  path: string,
): Promise<string | undefined> {
  const install = await deps.runner.run("npm", ["ci"], {
    cwd: join(path, "tools", "kore"),
  });
  if (install.code !== 0) {
    return `npm ci failed in the new worktree: ${describeFailure(install)}.`;
  }
  const harnessInstall = await deps.runner.run("npm", ["ci"], {
    cwd: join(path, "tools", "harness"),
  });
  return harnessInstall.code === 0
    ? undefined
    : `npm ci failed for the harness in the new worktree: ${describeFailure(harnessInstall)}.`;
}

async function installFromStore(
  deps: CliDeps,
  main: string,
  path: string,
): Promise<string | undefined> {
  const runtime = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  };
  for (const name of ["kore", "harness"]) {
    const installed = await installDependencies(deps, nodeLinkTree, runtime, {
      main,
      dir: join(path, "tools", name),
      name,
    });
    if ("error" in installed) {
      return installed.error;
    }
  }
  return undefined;
}

async function buildKore(
  deps: CliDeps,
  path: string,
): Promise<string | undefined> {
  const stale = await koreBuildRefusal(deps.runner, path, KORE_CLI);
  if (stale === undefined) {
    return undefined;
  }
  const build = await deps.runner.run("npm", ["run", "build", "--silent"], {
    cwd: join(path, "tools", "kore"),
  });
  return build.code === 0
    ? undefined
    : `Building the kore CLI failed in the new worktree: ${describeFailure(build)}. Run \`npm run build\` in tools/kore to see the compile error. Until the kore CLI is built, the judge's hostname claim check refuses every claim change.`;
}

async function create(
  deps: CliDeps,
  name: string,
  branch: string,
): Promise<Worktree | { error: string }> {
  const main = await mainRoot(deps);
  if (main === undefined) {
    return {
      error:
        "Cannot find the main checkout to create the worktree in. Run inside the repository or set KORE_ROOT to its root.",
    };
  }
  const worktree = { path: join(main, ".claude", "worktrees", name), branch };
  const existing = await deps.fs.exists(worktree.path);
  const refusal = existing ? await reuse(deps, name, worktree) : undefined;
  if (refusal !== undefined) {
    return { error: refusal };
  }
  const store = await dependencyStoreOn(deps, main);
  const add = existing
    ? undefined
    : await deps.runner.run(
        "git",
        [
          ...(store ? WITHOUT_CHECKOUT_HOOK : []),
          "worktree",
          "add",
          "-b",
          branch,
          worktree.path,
          "HEAD",
        ],
        { cwd: deps.cwd },
      );
  if (add !== undefined && add.code !== 0) {
    return {
      error: `git worktree add failed: ${describeFailure(add)}. A previous spawn may have left the worktree or branch: run ${removeCommands(worktree)}, or pass --branch <other>.`,
    };
  }
  const harness = join(worktree.path, "tools", "harness");
  const installed = store
    ? await installFromStore(deps, main, worktree.path)
    : await installWithNpm(deps, worktree.path);
  if (installed !== undefined) {
    return { error: `${installed} ${removeHint(worktree)}` };
  }
  const kore = await buildKore(deps, worktree.path);
  if (kore !== undefined) {
    return { error: `${kore} ${removeHint(worktree)}` };
  }
  const build = await deps.runner.run("npm", ["run", "build", "--silent"], {
    cwd: harness,
  });
  if (build.code !== 0) {
    return {
      error: `Building the harness bundle failed in the new worktree: ${describeFailure(build)}. The pane's guard hook would block every tool call. ${removeHint(worktree)}`,
    };
  }
  return worktree;
}

export interface Placement {
  worktree?: Worktree;
  cwd: string;
  left: string;
}

export async function place(
  deps: CliDeps,
  options: Record<string, string | boolean | undefined>,
  name: string,
): Promise<Placement | { error: string }> {
  if (options.worktree !== true) {
    return { cwd: deps.cwd, left: "" };
  }
  const branch = typeof options.branch === "string" ? options.branch : name;
  const worktree = await create(deps, name, branch);
  if ("error" in worktree) {
    return worktree;
  }
  return { worktree, cwd: worktree.path, left: ` ${removeHint(worktree)}` };
}
