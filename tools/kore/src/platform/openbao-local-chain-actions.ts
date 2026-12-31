import { stackDirectory } from "./openbao-local-login-names.js";
import {
  unrecordedPaths,
  type WrittenPaths,
} from "./openbao-made-up-values.js";
import type { ChainAction } from "./openbao-local-chain-steps.js";

export interface StepResult {
  result: string;
  message: string;
}

export interface StepContext {
  written: WrittenPaths;
}

export interface ChainDeps {
  installAndLogin: () => Promise<void>;
  open: () => Promise<StepResult>;
  pause: () => Promise<StepResult>;
  close: () => Promise<StepResult>;
  applyVault: (expectedName: string) => Promise<StepResult>;
  applyCredential: () => Promise<StepResult>;
  applyMadeUp: () => Promise<StepResult>;
  applySecretsApi: () => Promise<StepResult>;
  writeMadeUp: (written: WrittenPaths) => Promise<StepResult>;
  readChecks: () => Promise<StepResult>;
  restart: () => Promise<StepResult>;
}

export const vaultExpectedName = "kore-local";
export const wrongExpectedName = "kore-nonprod";
export const vaultStack = { name: "openbao-vault", directory: stackDirectory };

export class ChainActions {
  constructor(private readonly deps: ChainDeps) {}

  async run(
    action: ChainAction,
    context: StepContext = { written: unrecordedPaths },
  ): Promise<StepResult> {
    switch (action) {
      case "install-login-open":
        await this.deps.installAndLogin();
        return this.deps.open();
      case "apply-wrong-name":
        return this.deps.applyVault(wrongExpectedName);
      case "pause-open":
        return this.pauseThenOpen();
      case "prepare-close":
        return this.prepareThenClose();
      case "close":
        return this.deps.close();
      case "open-apply-stacks":
        return this.openThenApplyStacks();
      case "read-first-start":
        return this.deps.readChecks();
      case "write-made-up-values":
        return this.deps.writeMadeUp(context.written);
      case "restart":
        return this.deps.restart();
      default:
        throw new Error(
          `No action named ${String(action)} is known to the chain. Check the steps in openbao-local-chain-steps.ts.`,
        );
    }
  }

  private async pauseThenOpen(): Promise<StepResult> {
    const paused = await this.deps.pause();
    if (paused.result !== "paused") {
      return paused;
    }
    const opened = await this.deps.open();
    if (opened.result !== "open") {
      return opened;
    }
    return {
      result: "paused",
      message: `${paused.message} ${opened.message}`,
    };
  }

  private async prepareThenClose(): Promise<StepResult> {
    const opened = await this.deps.open();
    if (opened.result !== "open") {
      return opened;
    }
    const vault = await this.deps.applyVault(vaultExpectedName);
    if (vault.result !== "applied") {
      return vault;
    }
    const credential = await this.deps.applyCredential();
    if (credential.result !== "applied") {
      return credential;
    }
    return this.deps.close();
  }

  private async openThenApplyStacks(): Promise<StepResult> {
    const opened = await this.deps.open();
    if (opened.result !== "open") {
      return opened;
    }
    const vault = await this.deps.applyVault(vaultExpectedName);
    if (vault.result !== "applied") {
      return vault;
    }
    const madeUp = await this.deps.applyMadeUp();
    if (madeUp.result !== "applied") {
      return madeUp;
    }
    const secrets = await this.deps.applySecretsApi();
    return {
      result: secrets.result,
      message: `${opened.message} ${vault.message} ${madeUp.message} ${secrets.message}`,
    };
  }
}
