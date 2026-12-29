import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findRoot } from "../config/index.js";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import {
  LocalLoginProof,
  type ProofOutcome,
} from "./openbao-local-login-proof.js";
import { portListens, waitForPort } from "./openbao-local-login-stack.js";
import { refuseMissingValues } from "./openbao-local-login-values.js";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function runLocalLoginProof(options: {
  apply: boolean;
  remove: boolean;
  print: (line: string) => void;
}): Promise<ProofOutcome> {
  const root = await findRoot();
  await refuseMissingValues(root, exists);
  const runner: Runner = new ProcessRunner();
  const workdir = await mkdtemp(join(tmpdir(), "kore-openbao-local-"));
  return new LocalLoginProof({
    runner,
    root,
    workdir,
    apply: options.apply,
    ending: options.remove ? "remove" : "keep",
    print: options.print,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    remove: (path) => rm(path, { recursive: true, force: true }),
    waitForPort: (port) => waitForPort(port),
    portListens: (port) => portListens(port),
  }).run();
}
