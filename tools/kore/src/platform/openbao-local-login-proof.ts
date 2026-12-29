import type { Runner } from "../runtime/index.js";
import {
  makeAccount,
  ProofCalls,
  reasonOf,
  removeAccount,
} from "./openbao-local-login-calls.js";
import {
  auditDevice,
  auditLog,
  chart,
  installValues,
  loginAccount,
  loginAudience,
  loginMount,
  loginRole,
  loginSeconds,
  proofContext,
  proofNamespace,
  proofRelease,
  recoveryShares,
  recoveryThreshold,
  sealNode,
  sealPath,
} from "./openbao-local-login-names.js";
import {
  loginOf,
  shareCount,
  type Login,
} from "./openbao-local-login-parse.js";
import { restartOpenBao } from "./openbao-local-login-restart.js";
import { SealKey } from "./openbao-local-login-seal.js";
import { applyVaultStack } from "./openbao-local-login-stack.js";
import {
  keepClaimed,
  removeClaimed,
  type Ending,
  WayBack,
} from "./openbao-local-login-way-back.js";

export type ProofOutcome = "applied" | "planned";

export interface ProofDeps {
  runner: Runner;
  root: string;
  workdir: string;
  apply: boolean;
  ending: Ending;
  print: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  remove: (path: string) => Promise<void>;
  waitForPort: (port: number) => Promise<void>;
  portListens: (port: number) => Promise<boolean>;
}

export class LocalLoginProof {
  private token = "";
  private created = false;
  private started = false;
  private planOnly = false;
  private accountMade = false;
  private accountRemoved = false;
  private mountRemoved = false;
  private readonly calls: ProofCalls;
  private readonly seal: SealKey;

  constructor(private readonly deps: ProofDeps) {
    this.calls = new ProofCalls(deps.runner);
    this.seal = new SealKey(this.calls);
  }

  async run(): Promise<ProofOutcome> {
    try {
      return await this.steps();
    } finally {
      await this.wayBack();
    }
  }

  private async steps(): Promise<ProofOutcome> {
    this.deps.print(`The proof runs on commit ${await this.commit()}.`);
    await this.refuseOtherContext();
    await this.refuseExistingNamespace();
    this.started = true;
    await this.step(1, "make-seal-key", () => this.makeSealKey());
    await this.step(2, "install-openbao", () => this.install());
    await this.step(3, "login-as-bootstrap", () => this.login());
    await this.step(4, "apply-vault-stack", () => this.stack());
    if (this.planOnly) {
      return "planned";
    }
    await this.step(5, "recovery-shares", () => this.recovery());
    await this.step(6, "remove-login-mount", () => this.removeLogin());
    await this.step(7, "restart-openbao", () =>
      restartOpenBao(this.calls, this.deps.sleep),
    );
    return "applied";
  }

  private async step(
    number: number,
    name: string,
    body: () => Promise<string>,
  ): Promise<void> {
    const label = `step ${number} ${name}`;
    try {
      this.deps.print(`${label}: ${await body()}`);
    } catch (error) {
      this.deps.print(`${label}: failed, ${reasonOf(error)}`);
      throw error;
    }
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

  private async refuseExistingNamespace(): Promise<void> {
    const existing = await this.calls.kubectl("get namespace", [
      "get",
      "namespace",
      proofNamespace,
      "--ignore-not-found",
      "--output",
      "name",
    ]);
    if (existing.trim() !== "") {
      throw new Error(
        `The namespace ${proofNamespace} already exists in ${proofContext}. This run changes nothing in the cluster. Ask the lead how to proceed.`,
      );
    }
  }

  private async makeSealKey(): Promise<string> {
    await this.seal.make();
    return "seal key made on the node; mode 0400, owner 100, group 1000; never read";
  }

  private async install(): Promise<string> {
    this.created = true;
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

  private async login(): Promise<string> {
    await makeAccount(this.calls);
    this.accountMade = true;
    const attempt = await this.tryLogin();
    if (!attempt.accepted) {
      throw new Error(
        `the login as ${loginAccount} was refused: ${attempt.reason}. Check that the auth mount ${loginMount} and its role ${loginRole} exist in the local server configuration`,
      );
    }
    if (attempt.seconds !== loginSeconds) {
      throw new Error(
        `the login token lasts ${attempt.seconds} s, not ${loginSeconds} s. Check token_ttl of role ${loginRole} in the local server configuration`,
      );
    }
    this.token = attempt.token;
    return `service account ${loginAccount} made; logged in as ${loginAccount}; token of ${loginSeconds} s`;
  }

  private async tryLogin(): Promise<Login> {
    const jwt = (
      await this.calls.kubectl("create token", [
        "create",
        "token",
        loginAccount,
        "--namespace",
        proofNamespace,
        "--audience",
        loginAudience,
        "--duration",
        `${loginSeconds}s`,
      ])
    ).trim();
    const result = await this.calls.podRun(
      `BAO_ADDR=http://127.0.0.1:8200 bao write -format=json auth/${loginMount}/login role=${loginRole} jwt=-`,
      jwt,
    );
    return loginOf(result);
  }

  private async stack(): Promise<string> {
    const result = await applyVaultStack({
      runner: this.deps.runner,
      calls: this.calls,
      root: this.deps.root,
      workdir: this.deps.workdir,
      apply: this.deps.apply,
      token: this.token,
      print: this.deps.print,
      waitForPort: this.deps.waitForPort,
      portListens: this.deps.portListens,
    });
    this.planOnly = !result.applied;
    return result.summary;
  }

  private async recovery(): Promise<string> {
    const answer = await this.calls.bao(
      [
        "write",
        "-format=json",
        "sys/rotate/recovery/init",
        `secret_shares=${recoveryShares}`,
        `secret_threshold=${recoveryThreshold}`,
      ],
      this.token,
    );
    return `${shareCount(answer)} recovery shares made; none kept`;
  }

  private async removeLogin(): Promise<string> {
    await this.calls.bao(["auth", "disable", loginMount], this.token);
    this.mountRemoved = true;
    const attempt = await this.tryLogin();
    if (attempt.accepted) {
      throw new Error(
        `the login at auth/${loginMount} was still accepted after its mount was removed. Check that auth disable ${loginMount} reached this server`,
      );
    }
    await removeAccount(this.calls);
    this.accountRemoved = true;
    return `mount ${loginMount} removed; a login is refused; service account ${loginAccount} removed`;
  }

  private async wayBack(): Promise<void> {
    const way = new WayBack(this.deps.print);
    if (this.deps.ending === "remove") {
      await this.removeObjects(way);
    } else {
      await this.keepObjects(way);
    }
    await way.undo("state directory", () =>
      this.deps.remove(this.deps.workdir),
    );
    way.finish(this.started);
  }

  private async removeObjects(way: WayBack): Promise<void> {
    if (this.created) {
      await removeClaimed(way, this.calls);
    }
    if (this.seal.owned) {
      await way.undo(`seal key on ${sealNode}`, () => this.seal.remove());
    }
  }

  private async keepObjects(way: WayBack): Promise<void> {
    if (this.accountMade && !this.accountRemoved) {
      await way.undo(`service account ${loginAccount}`, () =>
        removeAccount(this.calls),
      );
    }
    if (this.created) {
      await keepClaimed(way, this.calls);
      if (!this.mountRemoved) {
        way.note(
          `login mount ${loginMount} stays on the server, with its role ${loginRole}`,
        );
      }
    }
    if (this.seal.owned) {
      way.note(`seal key ${sealPath} on ${sealNode} stays`);
    }
  }
}
