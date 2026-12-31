import type { Runner } from "../runtime/index.js";
import {
  makeAccount,
  removeAccount,
  type ProofCalls,
} from "./openbao-local-login-calls.js";
import {
  loginAccount,
  loginAudience,
  loginMount,
  loginRole,
  loginSeconds,
  proofNamespace,
  recoveryShares,
  recoveryThreshold,
} from "./openbao-local-login-names.js";
import {
  loginOf,
  recoveryShareList,
  type Login,
} from "./openbao-local-login-parse.js";
import { applyVaultStack } from "./openbao-local-login-stack.js";
import type { StateGuard } from "./openbao-local-login-guard.js";
import type { ReportedNameReader } from "./openbao-local-login-reported-name.js";

export interface BootstrapDeps {
  runner: Runner;
  root: string;
  stateDirectory: string;
  apply: boolean;
  print: (line: string) => void;
  waitForPort: (port: number) => Promise<void>;
  portListens: (port: number) => Promise<boolean>;
  reportedName?: ReportedNameReader;
}

export class BootstrapStage {
  private token = "";
  private shares: string[] = [];
  private accountInUse = false;
  private accountRemoved = false;
  private mountRemoved = false;
  private stackPlanned = false;

  constructor(
    private readonly calls: ProofCalls,
    private readonly deps: BootstrapDeps,
    private readonly guard: StateGuard,
  ) {}

  get planOnly(): boolean {
    return this.stackPlanned;
  }

  get accountOpen(): boolean {
    return this.accountInUse && !this.accountRemoved;
  }

  get mountGone(): boolean {
    return this.mountRemoved;
  }

  clearShares(): void {
    this.shares = [];
  }

  heldValues(): string[] {
    return [this.token, ...this.shares].filter((value) => value !== "");
  }

  async login(): Promise<string> {
    const account = await makeAccount(this.calls);
    this.accountInUse = true;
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
    const made = account === "made" ? "made" : "found and used again";
    return `service account ${loginAccount} ${made}; logged in as ${loginAccount}; token of ${loginSeconds} s`;
  }

  async stack(): Promise<string> {
    const result = await applyVaultStack({
      runner: this.deps.runner,
      calls: this.calls,
      root: this.deps.root,
      stateDirectory: this.deps.stateDirectory,
      apply: this.deps.apply,
      token: this.token,
      print: this.deps.print,
      waitForPort: this.deps.waitForPort,
      portListens: this.deps.portListens,
      checkPlan: (file) => this.guard.refuseIn(file, this.heldValues()),
      ...(this.deps.reportedName === undefined
        ? {}
        : { reportedName: this.deps.reportedName }),
    });
    this.stackPlanned = !result.applied;
    if (result.applied) {
      await this.guard.refuseHeld(this.heldValues());
    }
    return result.summary;
  }

  async recovery(): Promise<string> {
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
    this.shares = recoveryShareList(answer);
    await this.guard.refuseHeld(this.heldValues());
    return `${this.shares.length} recovery shares made; held in memory for this run only, never written`;
  }

  async removeLogin(): Promise<string> {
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

  private async tryLogin(): Promise<Login> {
    return bootstrapLogin(this.calls);
  }
}

export type LoginCalls = Pick<ProofCalls, "kubectl" | "podRun">;

export async function bootstrapLogin(calls: LoginCalls): Promise<Login> {
  const jwt = (
    await calls.kubectl("create token", [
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
  return loginWithToken(calls, jwt);
}

export async function loginWithToken(
  calls: LoginCalls,
  jwt: string,
): Promise<Login> {
  const result = await calls.podRun(
    `BAO_ADDR=http://127.0.0.1:8200 bao write -format=json auth/${loginMount}/login role=${loginRole} jwt=-`,
    jwt,
  );
  return loginOf(result);
}
