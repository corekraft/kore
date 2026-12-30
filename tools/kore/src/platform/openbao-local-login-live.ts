import {
  access,
  chmod,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "../config/index.js";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { stateDirectoryName } from "./openbao-local-login-names.js";
import {
  LocalLoginProof,
  type ProofOutcome,
} from "./openbao-local-login-proof.js";
import { portListens, waitForPort } from "./openbao-local-login-stack.js";
import { refuseMissingValues } from "./openbao-local-login-values.js";

const directoryMode = 0o700;
const recordMode = 0o600;

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export const nodeFiles = {
  exists,
  read: (path: string) => readFile(path, "utf8"),
  write: (path: string, text: string) =>
    writeFile(path, text, { mode: recordMode }),
  makeDirectory: async (path: string) => {
    await mkdir(path, { recursive: true, mode: directoryMode });
    await chmod(path, directoryMode);
  },
  remove: (path: string) => rm(path, { recursive: true, force: true }),
};

export async function runLocalLoginProof(options: {
  apply: boolean;
  print: (line: string) => void;
  stopAfterLogin?: boolean;
  runner?: Runner;
}): Promise<ProofOutcome> {
  const root = await findRoot();
  await refuseMissingValues(root, exists);
  const runner: Runner = options.runner ?? new ProcessRunner();
  return new LocalLoginProof({
    runner,
    root,
    stateDirectory: join(root, stateDirectoryName),
    apply: options.apply,
    files: nodeFiles,
    print: options.print,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    waitForPort: (port) => waitForPort(port),
    portListens: (port) => portListens(port),
    stopAfterLogin: options.stopAfterLogin === true,
  }).run();
}
