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
import {
  isDenied,
  noAnswer,
  notAProof,
  stateOf,
  type States,
} from "./openbao-bootstrap-removal-states.js";

const audience = "openbao-bootstrap";
const ordinaryRole = "kore-credential-provider";
const ordinaryAccount = "credential-provider";
const ordinaryNamespace = "kore-credential-provider";
const ordinaryAudience = "openbao";
const recoveryRunbook =
  "docs/domains/secrets/runbooks/set-up-openbao-after-the-bootstrap-policy-expires.md";

export interface BootstrapRemovalOutcome {
  status: "removed" | "not-removed-by-this-run";
  message: string;
}

function kubeContextOf(repository: Repository): string {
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

function requireSanitizedReadBeforeDisable(states: States): void {
  const what =
    "The old token read of sys/config/state/sanitized before the disable";
  const before = stateOf(states, "before_code");
  if (before === undefined) {
    throw noAnswer(what);
  }
  if (before !== "0") {
    throw notAProof(what, states.get("before_message"));
  }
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
    throw new Error(
      `The login cannot disable the mount, most likely because its policy has ended after 8 hours, so the login cannot remove the mount. Set OpenBao up by the recovery share way in [the runbook](${recoveryRunbook}).`,
    );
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

function readRemoval(states: States): "removed" | "login-denied" {
  if (requireLogin(states) === "login-denied") {
    return "login-denied";
  }
  requireSanitizedReadBeforeDisable(states);
  requireMountDisabled(states);
  requireSealReads(states);
  requireOldTokenRefused(states);
  requireSecondLoginRefused(states);
  return "removed";
}

async function ordinaryLoginReading(
  context: string,
  runner: Runner,
): Promise<BootstrapRemovalOutcome> {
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
  const states = await runInPod(
    context,
    ordinaryScript(ordinaryRole),
    token,
    runner,
  );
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
  const states = await runInPod(context, removalScript, token, runner);
  let verdict: "removed" | "login-denied";
  try {
    verdict = readRemoval(states);
  } catch (failure) {
    await removeAccount(context, runner);
    throw failure;
  }
  if (verdict === "login-denied") {
    return ordinaryLoginReading(context, runner);
  }
  await removeAccount(context, runner);
  return {
    status: "removed",
    message:
      "The mount bootstrap is removed. The same login gets 403 permission denied after the disable, the old token is refused, and the seal answers.",
  };
}
