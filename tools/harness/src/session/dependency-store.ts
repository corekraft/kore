import { createHash } from "node:crypto";
import { join } from "node:path";
import type { CliDeps } from "../runtime/index.js";
import { describeFailure } from "./describe-failure.js";

export const DEPENDENCY_STORE = ".kore/node-store";

const CACHES = [".cache", ".vite", ".vitest"] as const;

export interface LinkTree {
  copy(from: string, to: string, skip: readonly string[]): Promise<void>;
  seal(dir: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
}

export interface NodeRuntime {
  node: string;
  platform: string;
  arch: string;
}

export interface Package {
  main: string;
  dir: string;
  name: string;
}

export type Installed = { error: string } | Record<string, never>;

export function storeKey(
  name: string,
  lockfile: string,
  runtime: NodeRuntime,
): string {
  const digest = createHash("sha256")
    .update(`${runtime.node}\0${runtime.platform}\0${runtime.arch}\0`)
    .update(lockfile)
    .digest("hex");
  return `${name}-${digest.slice(0, 16)}`;
}

const reason = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

async function linkFromStore(
  deps: CliDeps,
  tree: LinkTree,
  store: string,
  modules: string,
): Promise<boolean> {
  try {
    await tree.copy(store, modules, CACHES);
    return true;
  } catch (error) {
    await deps.fs.remove(modules);
    deps.stderr(
      `Could not link ${store} into ${modules}: ${reason(error)}. npm ci ran instead.\n`,
    );
    return false;
  }
}

async function seed(
  deps: CliDeps,
  tree: LinkTree,
  pkg: Package,
  store: string,
  modules: string,
): Promise<void> {
  const temporary = `${store}.tmp-${deps.ids.next()}`;
  try {
    await tree.copy(modules, temporary, CACHES);
    await tree.seal(temporary);
    await tree.rename(temporary, store);
  } catch (error) {
    await deps.fs.remove(temporary);
    deps.stderr(
      `Could not add ${pkg.name} to the dependency store ${store}: ${reason(error)}. The worktree is ready; the next spawn runs npm ci.\n`,
    );
  }
}

export async function installDependencies(
  deps: CliDeps,
  tree: LinkTree,
  runtime: NodeRuntime,
  pkg: Package,
): Promise<Installed> {
  const lockfile = await deps.fs.readFile(join(pkg.dir, "package-lock.json"));
  const store = join(
    pkg.main,
    DEPENDENCY_STORE,
    storeKey(pkg.name, lockfile, runtime),
  );
  const modules = join(pkg.dir, "node_modules");
  if (
    (await deps.fs.exists(store)) &&
    (await linkFromStore(deps, tree, store, modules))
  ) {
    return {};
  }
  const install = await deps.runner.run("npm", ["ci"], { cwd: pkg.dir });
  if (install.code !== 0) {
    return {
      error: `npm ci failed for ${pkg.name} in the new worktree: ${describeFailure(install)}.`,
    };
  }
  await seed(deps, tree, pkg, store, modules);
  return {};
}
