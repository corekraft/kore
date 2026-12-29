import { stackDirectory } from "./openbao-local-login-names.js";
import type { ChainAction } from "./openbao-local-chain-steps.js";

export interface StepResult {
  result: string;
  message: string;
}

export interface ChainDeps {
  installAndLogin(): Promise<void>;
  open(): Promise<StepResult>;
  pause(): Promise<StepResult>;
  close(): Promise<StepResult>;
  applyVault(expectedName: string): Promise<StepResult>;
  restart(): Promise<StepResult>;
}

export const vaultExpectedName = "kore-local";
export const wrongExpectedName = "kore-nonprod";
export const vaultStack = { name: "openbao-vault", directory: stackDirectory };

export class ChainActions {
  constructor(private readonly deps: ChainDeps) {}

  async run(action: ChainAction): Promise<StepResult> {
    switch (action) {
      case "install-login-open":
        await this.deps.installAndLogin();
        return this.deps.open();
      case "apply-wrong-name":
        return this.deps.applyVault(wrongExpectedName);
      case "pause-open":
        return this.pauseThenOpen();
      case "close":
        return this.deps.close();
      case "open-apply":
        return this.openThenApply();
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

  private async openThenApply(): Promise<StepResult> {
    const opened = await this.deps.open();
    const applied = await this.deps.applyVault(vaultExpectedName);
    return {
      result: applied.result,
      message: `${opened.message} ${applied.message}`,
    };
  }
}
