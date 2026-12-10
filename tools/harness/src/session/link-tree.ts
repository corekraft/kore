import {
  chmod,
  link,
  lstat,
  mkdir,
  readdir,
  readlink,
  rename,
  symlink,
} from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { LinkTree } from "./dependency-store.js";

const WRITE_BITS = 0o222;
const PERMISSION_BITS = 0o7777;

async function copyTree(
  from: string,
  to: string,
  skip: readonly string[],
): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (skip.includes(entry.name)) {
      continue;
    }
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      await copyTree(source, target, []);
    } else if (entry.isSymbolicLink()) {
      const destination = await readlink(source);
      if (isAbsolute(destination)) {
        throw new Error(
          `${source} is an absolute symlink to ${destination}, so it cannot be shared`,
        );
      }
      await symlink(destination, target);
    } else if (entry.isFile()) {
      await link(source, target);
    }
  }
}

async function sealTree(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await sealTree(path);
    } else if (entry.isFile()) {
      const { mode } = await lstat(path);
      await chmod(path, mode & PERMISSION_BITS & ~WRITE_BITS);
    }
  }
}

export const nodeLinkTree: LinkTree = {
  copy: copyTree,
  seal: sealTree,
  rename: (from, to) => rename(from, to),
};
