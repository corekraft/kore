import { join } from "node:path";
import type { NamespaceProbe } from "./openbao-local-chain-namespaces.js";
import type { ChainRecord } from "./openbao-local-chain-run.js";
import { stateFolderNames } from "./openbao-local-chain-stacks.js";
import { stepKey, type ChainStep } from "./openbao-local-chain-steps.js";
import { proofNamespace } from "./openbao-local-login-names.js";

const sealStep = "make-seal-key";

export interface StartFiles {
  exists: (path: string) => Promise<boolean>;
  remove: (path: string) => Promise<void>;
}

export interface LoginStartRecord {
  passedSteps: () => string[];
  readonly namespaceMadeByRun: boolean;
  resetForStart: (keep: string) => Promise<void>;
}

export interface StartReset {
  loginPath: string;
  login: () => Promise<LoginStartRecord | undefined>;
  stateRoot: string;
  files: StartFiles;
}

export interface StartCheckInput {
  probe: NamespaceProbe;
  steps: readonly ChainStep[];
  chain: ChainRecord;
  print: (line: string) => void;
}

export interface StaleStartCheck extends StartReset, StartCheckInput {}

function refusal(): Error {
  return new Error(
    `The namespace ${proofNamespace} is absent, but the chain record holds passed steps, so the record names objects that are gone. To start, run the way back first: mise run secrets-local-chain-way-back. Nothing is changed.`,
  );
}

function chainHoldsPassed(check: StaleStartCheck): boolean {
  return check.steps.some((step) => check.chain.hasPassed(stepKey(step)));
}

async function removeStackFolders(check: StaleStartCheck): Promise<void> {
  for (const name of stateFolderNames) {
    const folder = join(check.stateRoot, name);
    if (await check.files.exists(folder)) {
      await check.files.remove(folder);
      check.print(
        `state folder ${folder} is removed: namespace ${proofNamespace} is absent, so the stack state names objects that are gone.`,
      );
    }
  }
}

async function resetLoginRecord(
  check: StaleStartCheck,
  login: LoginStartRecord,
): Promise<void> {
  for (const step of login.passedSteps()) {
    if (step !== sealStep) {
      check.print(
        `login record ${check.loginPath}: passed step ${step} is cleared, so the next start runs it again.`,
      );
    }
  }
  if (login.namespaceMadeByRun) {
    check.print(
      `login record ${check.loginPath}: namespaceMadeByRun is set to false, because namespace ${proofNamespace} is absent.`,
    );
  }
  await login.resetForStart(sealStep);
}

export async function checkStaleStart(check: StaleStartCheck): Promise<void> {
  const uid = await check.probe.uidOf(proofNamespace);
  if (uid !== undefined) {
    return;
  }
  if (chainHoldsPassed(check)) {
    throw refusal();
  }
  const login = await check.login();
  if (login === undefined || login.passedSteps().length === 0) {
    return;
  }
  await removeStackFolders(check);
  await resetLoginRecord(check, login);
}
