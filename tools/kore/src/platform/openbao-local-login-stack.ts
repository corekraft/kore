import { connect } from "node:net";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import {
  failure,
  runEnvironment,
  type ProofCalls,
} from "./openbao-local-login-calls.js";
import {
  proofContext,
  proofNamespace,
  proofService,
  stackDirectory,
  vaultPort,
} from "./openbao-local-login-names.js";
import {
  plannedChanges,
  type PlannedChange,
} from "./openbao-local-login-parse.js";

export interface StackOptions {
  runner: Runner;
  calls: ProofCalls;
  root: string;
  workdir: string;
  apply: boolean;
  token: string;
  print(line: string): void;
  waitForPort(port: number): Promise<void>;
}

export interface StackResult {
  applied: boolean;
  summary: string;
}

export async function applyVaultStack(
  options: StackOptions,
): Promise<StackResult> {
  const ca = (
    await options.calls.kubectl("get configmap", [
      "get",
      "configmap",
      "kube-root-ca.crt",
      "--namespace",
      "default",
      "--output",
      String.raw`jsonpath={.data.ca\.crt}`,
    ])
  ).trim();
  const forward = new AbortController();
  const running = options.runner.run(
    "kubectl",
    [
      "--context",
      proofContext,
      "port-forward",
      "--namespace",
      proofNamespace,
      `service/${proofService}`,
      `${vaultPort}:8200`,
    ],
    { capture: true, signal: forward.signal },
  );
  running.catch(() => undefined);
  try {
    await options.waitForPort(vaultPort);
    return await planAndApply(options, `http://127.0.0.1:${vaultPort}`, ca);
  } finally {
    forward.abort();
  }
}

async function planAndApply(
  options: StackOptions,
  address: string,
  ca: string,
): Promise<StackResult> {
  const env = {
    ...runEnvironment(),
    TF_DATA_DIR: join(options.workdir, "data"),
    TF_VAR_vault_address: address,
    TF_VAR_kubernetes_ca_cert: ca,
    VAULT_ADDR: address,
    VAULT_TOKEN: options.token,
  };
  const chdir = `-chdir=${join(options.root, stackDirectory)}`;
  const state = `-state=${join(options.workdir, "terraform.tfstate")}`;
  const plan = join(options.workdir, "plan.tfplan");
  const { calls } = options;

  await calls.tofu("init", env, [
    chdir,
    "init",
    "-input=false",
    "-lockfile=readonly",
    "-no-color",
  ]);
  await calls.tofu("plan", env, [
    chdir,
    "plan",
    "-input=false",
    "-no-color",
    state,
    `-out=${plan}`,
  ]);
  const changes = plannedChanges(
    await calls.tofu("show", env, [chdir, "show", "-json", plan]),
  );
  for (const change of changes) {
    options.print(`  ${change.actions.join("+")} ${change.address}`);
  }
  refuseDeletes(changes);
  if (!options.apply) {
    return {
      applied: false,
      summary: `planned ${changes.length} changes; stop for a yes, then rerun with --apply`,
    };
  }
  await calls.tofu("apply", env, [
    chdir,
    "apply",
    "-input=false",
    "-no-color",
    state,
    plan,
  ]);
  const again = await calls.raw(
    "tofu",
    [chdir, "plan", "-input=false", "-no-color", "-detailed-exitcode", state],
    { env },
  );
  if (again.code !== 0) {
    throw failure("the second plan after the apply", again);
  }
  return {
    applied: true,
    summary: `applied ${changes.length} changes; the second plan is empty`,
  };
}

const portWaitMs = 30_000;

export function waitForPort(port: number): Promise<void> {
  const deadline = Date.now() + portWaitMs;
  return new Promise((resolve, reject) => {
    const attempt = (): void => {
      const socket = connect(port, "127.0.0.1");
      socket.once("connect", () => {
        socket.end();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() > deadline) {
          reject(
            new Error(
              `the port forward to the OpenBao service did not open within ${portWaitMs / 1000} s. Check that the service openbao exists in namespace openbao on k3d-kore-local`,
            ),
          );
          return;
        }
        setTimeout(attempt, 500);
      });
    };
    attempt();
  });
}

function refuseDeletes(changes: PlannedChange[]): void {
  const deletes = changes.filter(({ actions }) => actions.includes("delete"));
  if (deletes.length > 0) {
    throw new Error(
      `The plan deletes or replaces ${deletes.length} object${deletes.length === 1 ? "" : "s"}. The first apply of this stack creates objects only, so this run stops before any write. Read the plan lines above.`,
    );
  }
}
