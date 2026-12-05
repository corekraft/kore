import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  RUN_ROOT_PREFIX,
  isOwnRunRoot,
  runIsAlive,
  staleHostRoots,
} from "./test-host-root-support.js";

export async function setup(): Promise<void> {
  const dir = tmpdir();
  const names = await readdir(dir);
  for (const name of staleHostRoots(RUN_ROOT_PREFIX, names, (pid) =>
    runIsAlive(pid),
  )) {
    await rm(join(dir, name), { recursive: true, force: true });
  }
  process.env.KORE_TEST_RUN_ROOT = await mkdtemp(
    join(dir, `${RUN_ROOT_PREFIX}${process.pid}-`),
  );
}

export async function teardown(): Promise<void> {
  delete process.env.KORE_TEST_RUN_ROOT;
  const dir = tmpdir();
  const names = await readdir(dir);
  for (const name of names.filter((entry) =>
    isOwnRunRoot(entry, process.pid),
  )) {
    await rm(join(dir, name), { recursive: true, force: true });
  }
}
