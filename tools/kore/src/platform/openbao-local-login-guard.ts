import type { ProofCalls } from "./openbao-local-login-calls.js";
import {
  proofContext,
  proofNamespace,
  stackDirectory,
} from "./openbao-local-login-names.js";
import {
  planFileOf,
  stackShow,
  stateFileOf,
} from "./openbao-local-login-stack.js";
import {
  recordPath,
  StateRecord,
  type StateFiles,
} from "./openbao-local-login-state.js";
import { holdsSecret } from "./openbao-local-login-tokens.js";

export class StateGuard {
  private record: StateRecord | undefined;
  private opened = false;

  constructor(
    private readonly calls: ProofCalls,
    private readonly root: string,
    private readonly stateDirectory: string,
    private readonly files: StateFiles,
    private readonly directory: string = stackDirectory,
  ) {}

  get isOpen(): boolean {
    return this.opened;
  }

  hasPassed(step: string): boolean {
    return this.record?.hasPassed(step) === true;
  }

  async markPassed(step: string): Promise<void> {
    await this.requireRecord().markPassed(step);
  }

  async markNamespaceMade(): Promise<void> {
    await this.requireRecord().markNamespaceMade();
  }

  async open(): Promise<void> {
    const path = recordPath(this.stateDirectory);
    const existing = await StateRecord.load(path, this.files);
    await this.refuseExistingNamespace(existing?.namespaceMadeByRun === true);
    await this.files.makeDirectory(this.stateDirectory);
    this.opened = true;
    this.record = existing ?? (await StateRecord.create(path, this.files));
  }

  async refuseHeld(held: string[]): Promise<void> {
    const files = [
      planFileOf(this.stateDirectory),
      stateFileOf(this.stateDirectory),
    ];
    for (const file of files) {
      if (await this.files.exists(file)) {
        await this.refuseIn(file, held);
      }
    }
  }

  async refuseIn(file: string, held: string[]): Promise<void> {
    const shown = await stackShow(this.calls, this.root, file, this.directory);
    if (holdsSecret(shown, held)) {
      throw new Error(
        `${file} holds the login token or a recovery share. Nothing is written after this point, and the value is not printed. Ask the lead how to proceed.`,
      );
    }
  }

  private requireRecord(): StateRecord {
    if (this.record === undefined) {
      throw new Error("the state record is not open, so no step can run");
    }
    return this.record;
  }

  private async refuseExistingNamespace(madeByRun: boolean): Promise<void> {
    const existing = await this.calls.kubectl("get namespace", [
      "get",
      "namespace",
      proofNamespace,
      "--ignore-not-found",
      "--output",
      "name",
    ]);
    if (existing.trim() !== "" && !madeByRun) {
      throw new Error(
        `The namespace ${proofNamespace} already exists in ${proofContext}, and no record of an earlier run says that this proof made it. This run changes nothing in the cluster. Ask the lead how to proceed.`,
      );
    }
  }
}
