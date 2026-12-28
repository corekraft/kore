import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findRoot } from "../config/index.js";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import {
  LocalLoginProof,
  type ProofOutcome,
} from "./openbao-local-login-proof.js";
import { waitForPort } from "./openbao-local-login-stack.js";

export async function runLocalLoginProof(options: {
  apply: boolean;
  print: (line: string) => void;
}): Promise<ProofOutcome> {
  const root = await findRoot();
  const runner: Runner = new ProcessRunner();
  const workdir = await mkdtemp(join(tmpdir(), "kore-openbao-local-"));
  return new LocalLoginProof({
    runner,
    root,
    workdir,
    apply: options.apply,
    print: options.print,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    remove: (path) => rm(path, { recursive: true, force: true }),
    waitForPort: (port) => waitForPort(port),
  }).run();
}
