import { ProofCalls, reasonOf } from "./openbao-local-login-calls.js";
import {
  auditDevice,
  auditLog,
  chart,
  installValues,
  proofContext,
  proofNamespace,
  proofRelease,
} from "./openbao-local-login-names.js";
import {
  BootstrapStage,
  type BootstrapDeps,
} from "./openbao-local-login-bootstrap.js";
import { endRun } from "./openbao-local-login-ending.js";
import { StateGuard } from "./openbao-local-login-guard.js";
import { restartOpenBao } from "./openbao-local-login-restart.js";
import { SealKey } from "./openbao-local-login-seal.js";
import type { StateFiles } from "./openbao-local-login-state.js";

export type ProofOutcome = "applied" | "planned" | "logged-in";

export interface ProofDeps extends BootstrapDeps {
  files: StateFiles;
  sleep: (ms: number) => Promise<void>;
  stopAfterLogin?: boolean;
}

export class LocalLoginProof {
  private readonly calls: ProofCalls;
  private readonly seal: SealKey;
  private readonly guard: StateGuard;
  private readonly bootstrap: BootstrapStage;
  private started = false;
  private created = false;

  constructor(private readonly deps: ProofDeps) {
    this.calls = new ProofCalls(deps.runner);
    this.seal = new SealKey(this.calls);
    this.guard = new StateGuard(
      this.calls,
      deps.root,
      deps.stateDirectory,
      deps.files,
    );
    this.bootstrap = new BootstrapStage(this.calls, deps, this.guard);
  }

  async run(): Promise<ProofOutcome> {
    let outcome: ProofOutcome | undefined;
    try {
      outcome = await this.steps();
      return outcome;
    } finally {
      this.bootstrap.clearShares();
      await this.end(outcome === "applied");
    }
  }

  private async steps(): Promise<ProofOutcome> {
    this.deps.print(`The proof runs on commit ${await this.commit()}.`);
    await this.refuseOtherContext();
    await this.guard.open();
    this.deps.print(
      `The state directory is ${this.deps.stateDirectory}. It stays until the whole run passes.`,
    );
    this.started = true;
    this.created = this.guard.hasPassed("install-openbao");
    await this.guard.refuseHeld([]);
    await this.step(1, "make-seal-key", () => this.makeSealKey());
    await this.step(2, "install-openbao", () => this.install());
    await this.step(
      3,
      "login-as-bootstrap",
      () => this.bootstrap.login(),
      !this.guard.hasPassed("remove-login-mount"),
    );
    if (this.deps.stopAfterLogin === true) {
      return "logged-in";
    }
    await this.step(4, "apply-vault-stack", () => this.bootstrap.stack());
    if (this.bootstrap.planOnly) {
      return "planned";
    }
    await this.step(5, "recovery-shares", () => this.bootstrap.recovery());
    await this.step(6, "remove-login-mount", () =>
      this.bootstrap.removeLogin(),
    );
    await this.step(7, "restart-openbao", () =>
      restartOpenBao(this.calls, this.deps.sleep),
    );
    return "applied";
  }

  private async step(
    number: number,
    name: string,
    body: () => Promise<string>,
    due = !this.guard.hasPassed(name),
  ): Promise<void> {
    const label = `step ${number} ${name}`;
    if (!due) {
      this.deps.print(`${label}: passed in an earlier run`);
      return;
    }
    try {
      this.deps.print(`${label}: ${await body()}`);
      if (!this.bootstrap.planOnly) {
        await this.guard.markPassed(name);
      }
    } catch (error) {
      this.deps.print(`${label}: failed, ${reasonOf(error)}`);
      throw error;
    }
  }

  private async end(applied: boolean): Promise<void> {
    await endRun({
      print: this.deps.print,
      calls: this.calls,
      files: this.deps.files,
      stateDirectory: this.deps.stateDirectory,
      applied,
      started: this.started,
      opened: this.guard.isOpen,
      created: this.created,
      sealKept: this.seal.owned || this.guard.hasPassed("make-seal-key"),
      accountOpen: this.bootstrap.accountOpen,
      mountRemoved: this.bootstrap.mountGone,
    });
  }

  private async commit(): Promise<string> {
    return (
      await this.calls.call("rev-parse", "git", ["rev-parse", "HEAD"])
    ).trim();
  }

  private async refuseOtherContext(): Promise<void> {
    const current = (
      await this.calls.call("config current-context", "kubectl", [
        "config",
        "current-context",
      ])
    ).trim();
    if (current !== proofContext) {
      throw new Error(
        `The proof runs only on the context ${proofContext}, and the current context is ${current}. Run kubectl config use-context ${proofContext}, then run the proof again.`,
      );
    }
  }

  private async makeSealKey(): Promise<string> {
    await this.seal.make();
    return "seal key made on the node; mode 0400, owner 100, group 1000; never read";
  }

  private async install(): Promise<string> {
    this.created = true;
    await this.guard.markNamespaceMade();
    await this.calls.helm("upgrade", [
      "upgrade",
      "--install",
      proofRelease,
      chart.name,
      "--repo",
      chart.repository,
      "--version",
      chart.version,
      "--kube-context",
      proofContext,
      "--namespace",
      proofNamespace,
      "--create-namespace",
      "--wait",
      "--timeout",
      "10m",
      ...installValues.flatMap((file) => [
        "--values",
        `${this.deps.root}/${file}`,
      ]),
    ]);
    return `installed; ${await this.auditLines()}`;
  }

  private async auditLines(): Promise<string> {
    const result = await this.calls.podRun(
      `test -s ${auditLog} && wc -l < ${auditLog}`,
    );
    const lines = Number(result.stdout.trim());
    if (result.code !== 0 || !Number.isInteger(lines) || lines < 1) {
      throw new Error(
        `the audit device is off: ${auditLog} is missing or empty. Check that the audit device ${auditDevice} is set in the audit block of the local server configuration`,
      );
    }
    return `audit device ${auditDevice} on, ${lines} lines written`;
  }
}
