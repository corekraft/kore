import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  account,
  createToken,
  namespace,
  removeAccount,
  runInPod,
} from "./openbao-bootstrap-removal-kubectl.js";
import {
  ordinaryScript,
  removalScript,
} from "./openbao-bootstrap-removal-scripts.js";
import { loginNamesOf, type LoginNames } from "./openbao-bootstrap-names.js";
import {
  isDenied,
  noAnswer,
  notAProof,
  stateOf,
  type States,
} from "./openbao-bootstrap-removal-states.js";

const audience = "openbao-bootstrap";
export const ordinaryRole = "kore-credential-provider";
const ordinaryAccount = "credential-provider";
const ordinaryNamespace = "kore-credential-provider";
const ordinaryAudience = "openbao";
const recoveryRunbook =
  "docs/domains/secrets/runbooks/set-up-openbao-after-the-bootstrap-policy-expires.md";
const policyEndedMessage = `The bootstrap policy has ended, 8 hours after the setup. The setup works. The mount \`bootstrap\` stays, and its login has no right any more. The recovery shares can remove it, as [the runbook](${recoveryRunbook}) says. Do not install again. Nothing is removed by this run.`;

export interface BootstrapRemovalOutcome {
  status: "removed" | "not-removed-by-this-run" | "paused";
  message: string;
}

export function kubeContextOf(repository: Repository): string {
  const context = repository.environment.kubeContext;
  if (!context) {
    throw new Error(
      `The OpenBao bootstrap removal needs a kube context, and environment ${repository.environment.name} has none. Set kubeContext in its environment file, then run the removal again.`,
    );
  }
  return context;
}

function requireLogin(states: States): "ok" | "login-denied" {
  const login = stateOf(states, "login_code");
  if (login === undefined) {
    throw noAnswer("The bootstrap login");
  }
  if (login === "0") {
    return "ok";
  }
  if (isDenied(states.get("login_message"))) {
    return "login-denied";
  }
  throw notAProof("The bootstrap login", states.get("login_message"));
}

function requirePolicyLive(states: States): void {
  const sanitized = stateOf(states, "sanitized_code");
  if (sanitized === undefined) {
    throw noAnswer("The read of sys/config/state/sanitized");
  }
  if (sanitized === "0") {
    return;
  }
  if (isDenied(states.get("sanitized_message"))) {
    throw new Error(policyEndedMessage);
  }
  throw notAProof(
    "The read of sys/config/state/sanitized",
    states.get("sanitized_message"),
  );
}

function requireMountDisabled(states: States): void {
  const mount = stateOf(states, "mount_code");
  if (mount === undefined) {
    throw noAnswer("The mount disable");
  }
  if (mount === "0") {
    return;
  }
  if (isDenied(states.get("mount_message"))) {
    throw new Error(policyEndedMessage);
  }
  throw notAProof("The mount disable", states.get("mount_message"));
}

function requireSealReads(states: States): void {
  const seal = stateOf(states, "seal_code");
  if (seal === undefined) {
    throw noAnswer("The seal read after the disable");
  }
  if (seal !== "0") {
    throw notAProof(
      "The seal read after the disable",
      states.get("seal_message"),
    );
  }
}

function requireOldTokenRefused(states: States): void {
  const old = stateOf(states, "old_code");
  if (old === undefined) {
    throw noAnswer("The old token");
  }
  if (old === "0") {
    throw new Error(
      "The old token still works after the disable, so the disable did not revoke it. Nothing is reported as removed. Check the mount bootstrap in OpenBao, then run the removal again.",
    );
  }
  if (!isDenied(states.get("old_message"))) {
    throw notAProof("The old token", states.get("old_message"));
  }
}

function requireSecondLoginRefused(states: States): void {
  const second = stateOf(states, "second_code");
  if (second === undefined) {
    throw noAnswer("The second login");
  }
  if (second === "0") {
    throw new Error(
      "The second login still works after the mount was disabled, so the mount still exists. Nothing is reported as removed. Check the mount bootstrap in OpenBao, then run the removal again.",
    );
  }
  if (!isDenied(states.get("second_message"))) {
    throw notAProof("The second login", states.get("second_message"));
  }
}

type Verdict =
  | { kind: "removed" }
  | { kind: "login-denied" }
  | { kind: "missing"; paths: string[] };

function missingReads(states: States): string[] {
  const paths: string[] = [];
  for (const key of states.keys()) {
    const match = /^(role|policy)_(.+)_code$/.exec(key);
    if (match === null) {
      continue;
    }
    const name = match[2] ?? "";
    const path =
      match[1] === "role"
        ? `auth/kubernetes/role/${name}`
        : `sys/policies/acl/${name}`;
    const code = stateOf(states, key);
    if (code === undefined) {
      throw noAnswer(`The read of ${path}`);
    }
    if (code !== "0") {
      paths.push(path);
    }
  }
  return paths;
}

function requireNamed(names: LoginNames): void {
  if (names.roles.length === 0 || names.policies.length === 0) {
    throw new Error(
      "The OpenBao bootstrap login names no role or no policy in its operator login values, so the proof has nothing to read. Nothing is disabled. Name each role and each policy in those values, then run kore openbao-bootstrap close again.",
    );
  }
}

function readRemoval(states: States): Verdict {
  if (requireLogin(states) === "login-denied") {
    return { kind: "login-denied" };
  }
  requirePolicyLive(states);
  const paths = missingReads(states);
  if (paths.length > 0) {
    return { kind: "missing", paths };
  }
  requireMountDisabled(states);
  requireSealReads(states);
  requireOldTokenRefused(states);
  requireSecondLoginRefused(states);
  return { kind: "removed" };
}

export async function ordinaryStates(
  context: string,
  runner: Runner,
): Promise<States> {
  const token = await createToken(
    context,
    {
      serviceAccount: ordinaryAccount,
      namespace: ordinaryNamespace,
      audience: ordinaryAudience,
      duration: "600s",
    },
    runner,
  );
  return await runInPod(context, ordinaryScript(ordinaryRole), token, runner);
}

async function ordinaryLoginReading(
  context: string,
  runner: Runner,
): Promise<BootstrapRemovalOutcome> {
  const states = await ordinaryStates(context, runner);
  if (stateOf(states, "ordinary_code") !== "0") {
    throw new Error(
      `The bootstrap login gets 403, and the ordinary login as the role ${ordinaryRole} fails: ${states.get("ordinary_message") ?? "no answer"}. The setup is not in its normal state. Set OpenBao up by the recovery share way in [the runbook](${recoveryRunbook}), then run platform up again.`,
    );
  }
  await removeAccount(context, runner);
  return {
    status: "not-removed-by-this-run",
    message: `The bootstrap login gets 403. An earlier run may have removed the mount, or the login does not work. This step cannot tell which, so it does not report the mount as removed. The ordinary login as the role ${ordinaryRole} works, so the setup is in its normal state.`,
  };
}

export async function removeOpenBaoBootstrapLogin(
  repository: Repository,
  runner: Runner,
): Promise<BootstrapRemovalOutcome> {
  const context = kubeContextOf(repository);
  const token = await createToken(
    context,
    { serviceAccount: account, namespace, audience, duration: "900s" },
    runner,
  );
  const names = await loginNamesOf(repository.root, repository.environment);
  requireNamed(names);
  const states = await runInPod(context, removalScript(names), token, runner);
  let verdict: Verdict;
  try {
    verdict = readRemoval(states);
  } catch (failure) {
    await removeAccount(context, runner);
    throw failure;
  }
  if (verdict.kind === "login-denied") {
    return ordinaryLoginReading(context, runner);
  }
  await removeAccount(context, runner);
  if (verdict.kind === "missing") {
    return {
      status: "paused",
      message: `The login cannot read ${verdict.paths.join(", ")}. Nothing is disabled, so the mount bootstrap stays. Make each named path exist, then run kore openbao-bootstrap close again.`,
    };
  }
  return {
    status: "removed",
    message:
      "The mount bootstrap is removed. The same login gets 403 permission denied after the disable, the old token is refused, and the seal answers.",
  };
}
