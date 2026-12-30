import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  account,
  namespace,
  removeAccount,
} from "./openbao-bootstrap-removal-kubectl.js";
import {
  kubeContextOf,
  ordinaryRole,
  ordinaryStates,
  removeOpenBaoBootstrapLogin,
  type BootstrapRemovalOutcome,
} from "./openbao-bootstrap-removal.js";
import { stateOf } from "./openbao-bootstrap-removal-states.js";

export const openBaoFlag = "openbao";

export interface LoginOutcome {
  happened: "open" | "pause" | "close";
  result?: "removed" | "not proved" | "paused";
  message: string;
}

function requireFlag(repository: Repository): void {
  if (!featureEnabled(repository.environment, openBaoFlag)) {
    const name = repository.environment.name;
    throw new Error(
      `The flag openbao is off in environment ${name}, so the bootstrap login command does nothing there. Turn it on with \`harness flag activate openbao --environment ${name}\`, then run the command again.`,
    );
  }
}

function requireNotProd(repository: Repository): void {
  if (repository.environment.name === "prod") {
    throw new Error(
      "kore openbao-bootstrap refuses kore-prod. The bootstrap login is for nonprod only, so no account is created or closed in prod. Run the command with --environment nonprod.",
    );
  }
}

async function createAccount(context: string, runner: Runner): Promise<void> {
  await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      namespace,
      "create",
      "serviceaccount",
      account,
    ],
    { capture: true },
  );
}

async function accountExists(
  context: string,
  runner: Runner,
): Promise<boolean> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      namespace,
      "get",
      "serviceaccount",
      account,
      "--ignore-not-found",
      "--output",
      "name",
    ],
    { capture: true },
  );
  return stdout.trim() !== "";
}

async function ordinaryFailure(
  context: string,
  runner: Runner,
): Promise<string | undefined> {
  const states = await ordinaryStates(context, runner);
  if (stateOf(states, "ordinary_code") === "0") {
    return undefined;
  }
  return `The ordinary login as the role ${ordinaryRole} fails: ${states.get("ordinary_message") ?? "no answer"}.`;
}

export async function openBootstrapLogin(
  repository: Repository,
  runner: Runner,
): Promise<LoginOutcome> {
  requireFlag(repository);
  requireNotProd(repository);
  const context = kubeContextOf(repository);
  if (await accountExists(context, runner)) {
    return {
      happened: "open",
      message: `The account ${account} is already open in namespace ${namespace}, so open created nothing. Apply the OpenBao setup now. When the apply fails, run kore openbao-bootstrap pause. When it succeeds, run kore openbao-bootstrap close.`,
    };
  }
  await createAccount(context, runner);
  return {
    happened: "open",
    message: `The account ${account} is created in namespace ${namespace}. Apply the OpenBao setup now. When the apply fails, run kore openbao-bootstrap pause. When it succeeds, run kore openbao-bootstrap close.`,
  };
}

export async function pauseBootstrapLogin(
  repository: Repository,
  runner: Runner,
): Promise<LoginOutcome> {
  requireFlag(repository);
  await removeAccount(kubeContextOf(repository), runner);
  return {
    happened: "pause",
    result: "paused",
    message: `The account ${account} is deleted, and the mount bootstrap stays. Run kore openbao-bootstrap open again before the next apply, or run kore openbao-bootstrap close once the setup succeeds.`,
  };
}

function messageOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.message : String(thrown);
}

export async function closeBootstrapLogin(
  repository: Repository,
  runner: Runner,
): Promise<LoginOutcome> {
  requireFlag(repository);
  requireNotProd(repository);
  const context = kubeContextOf(repository);
  try {
    return await closeWithProof(repository, context, runner);
  } catch (thrown) {
    return {
      happened: "close",
      result: "not proved",
      message: messageOf(thrown),
    };
  }
}

async function closeWithProof(
  repository: Repository,
  context: string,
  runner: Runner,
): Promise<LoginOutcome> {
  try {
    const failure = await ordinaryFailure(context, runner);
    if (failure !== undefined) {
      const paused = await pauseBootstrapLogin(repository, runner);
      return {
        happened: "pause",
        result: "paused",
        message: `close removed nothing. ${failure} The mount is removed only when the ordinary login works. Make the role ${ordinaryRole} work, then run kore openbao-bootstrap close again. ${paused.message}`,
      };
    }
    if (!(await accountExists(context, runner))) {
      await createAccount(context, runner);
    }
    const removal: BootstrapRemovalOutcome = await removeOpenBaoBootstrapLogin(
      repository,
      runner,
    );
    if (removal.status === "paused") {
      return {
        happened: "pause",
        result: "paused",
        message: `close removed nothing. ${removal.message}`,
      };
    }
    return {
      happened: "close",
      result: removal.status === "removed" ? "removed" : "not proved",
      message: removal.message,
    };
  } finally {
    await removeAccount(context, runner);
  }
}

export async function openBootstrapNotice(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  if (!featureEnabled(repository.environment, openBaoFlag)) {
    return undefined;
  }
  if (!(await accountExists(kubeContextOf(repository), runner))) {
    return undefined;
  }
  return `The OpenBao setup is still open: the account ${account} exists in namespace ${namespace}. platform up removes nothing. Run kore openbao-bootstrap close once the setup succeeds, or kore openbao-bootstrap pause to stop it.`;
}
