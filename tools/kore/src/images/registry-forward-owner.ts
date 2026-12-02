import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Repository } from "../config/index.js";
import { hostRoot, processAlive } from "../runtime/index.js";

export interface ForwardOwner {
  pid: number;
  root: string;
  starter: number;
}

function ownerFile(context: string): string {
  return join(hostRoot(), ".kore", "registry-forward", `${context}.json`);
}

export async function recordForwardOwner(
  repository: Repository,
  pid: number,
): Promise<void> {
  const file = ownerFile(repository.environment.kubeContext);
  await mkdir(dirname(file), { recursive: true });
  const owner: ForwardOwner = {
    pid,
    root: repository.root,
    starter: process.pid,
  };
  await writeFile(file, JSON.stringify(owner));
}

export async function readForwardOwner(
  context: string,
): Promise<ForwardOwner | undefined> {
  try {
    const owner = JSON.parse(await readFile(ownerFile(context), "utf8")) as {
      pid?: unknown;
      root?: unknown;
      starter?: unknown;
    };
    return Number.isInteger(owner.pid) &&
      typeof owner.root === "string" &&
      Number.isInteger(owner.starter)
      ? {
          pid: owner.pid as number,
          root: owner.root,
          starter: owner.starter as number,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

export async function clearForwardOwner(context: string): Promise<void> {
  await rm(ownerFile(context), { force: true });
}

export function ownershipConflict(
  owner: ForwardOwner | undefined,
  root: string,
): string | undefined {
  if (owner === undefined) {
    return undefined;
  }
  if (owner.root !== root) {
    return existsSync(owner.root)
      ? `it was started from ${owner.root}, so stop it from there`
      : undefined;
  }
  return owner.starter !== process.pid && processAlive(owner.starter)
    ? `it was started by kore process ${owner.starter} in this worktree, so stop it from there`
    : undefined;
}
