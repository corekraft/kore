import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeFiles } from "./openbao-local-login-live.js";
import {
  proofNamespace,
  stateDirectoryName,
} from "./openbao-local-login-names.js";
import {
  chainStateRoot,
  openChainRecord,
} from "./openbao-local-chain-record.js";
import { chainSteps, stepKey } from "./openbao-local-chain-steps.js";
import { StateRecord, recordPath } from "./openbao-local-login-state.js";

export const passedLoginSteps = [
  "make-seal-key",
  "install-openbao",
  "login-as-bootstrap",
];

export const stackNames: readonly string[] = [
  "openbao-vault",
  "credential-provider",
  "made-up-role",
  "secrets-api",
];

export interface Scratch {
  root: string;
  remove: () => Promise<void>;
}

export async function makeScratch(): Promise<Scratch> {
  const base = fileURLToPath(
    new URL("../../../../.kore/tmp/", import.meta.url),
  );
  await mkdir(base, { recursive: true });
  const root = await mkdtemp(join(base, "stale-start-"));
  return {
    root,
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

export function loginPathOf(root: string): string {
  return recordPath(join(root, stateDirectoryName));
}

export async function seedFailedRun(root: string): Promise<void> {
  const stateRoot = chainStateRoot(root);
  const chain = await openChainRecord(stateRoot, nodeFiles);
  for (const step of chainSteps) {
    await chain.markPassed(stepKey(step));
  }
  await chain.markNamespace(proofNamespace, {
    createdByRun: true,
    uid: "uid-openbao",
  });
  await chain.markNamespace("kore-credential-provider", {
    createdByRun: true,
    uid: "uid-credential",
  });
  await nodeFiles.makeDirectory(join(root, stateDirectoryName));
  const login = await StateRecord.create(loginPathOf(root), nodeFiles);
  for (const step of passedLoginSteps) {
    await login.markPassed(step);
  }
  await login.markNamespaceMade();
  for (const name of stackNames) {
    await nodeFiles.makeDirectory(join(stateRoot, name));
    await nodeFiles.write(join(stateRoot, name, "terraform.tfstate"), "{}\n");
  }
}

export async function loginStateOf(root: string) {
  const body = JSON.parse(await nodeFiles.read(loginPathOf(root))) as {
    passed: string[];
    namespaceMadeByRun: boolean;
  };
  return { passed: body.passed, namespaceMadeByRun: body.namespaceMadeByRun };
}

export async function stackFoldersOf(root: string): Promise<string[]> {
  const found: string[] = [];
  for (const name of stackNames) {
    if (await nodeFiles.exists(join(chainStateRoot(root), name))) {
      found.push(name);
    }
  }
  return found;
}

export async function chainHasPassed(root: string): Promise<boolean> {
  const chain = await openChainRecord(chainStateRoot(root), nodeFiles);
  return chain.hasPassed("install-and-login-then-open");
}
