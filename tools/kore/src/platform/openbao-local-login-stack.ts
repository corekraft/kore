import { connect } from "node:net";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import {
  runEnvironment,
  tofuFailure,
  type ProofCalls,
} from "./openbao-local-login-calls.js";
import {
  expectedClusterName,
  planName,
  proofContext,
  proofNamespace,
  proofService,
  stackDirectory,
  stateName,
  vaultPort,
} from "./openbao-local-login-names.js";
import {
  plannedChanges,
  type PlannedChange,
} from "./openbao-local-login-parse.js";
import { secondPlanRefusal } from "./openbao-local-login-second-plan.js";
import {
  refuseOtherCluster,
  type ReportedNameReader,
} from "./openbao-local-login-reported-name.js";

export interface StackOptions {
  runner: Runner;
  calls: ProofCalls;
  root: string;
  stateDirectory: string;
  apply: boolean;
  token: string;
  print: (line: string) => void;
  waitForPort(port: number): Promise<void>;
  portListens(port: number): Promise<boolean>;
  checkPlan(file: string): Promise<void>;
  reportedName?: ReportedNameReader;
  directory?: string;
  variables?: Record<string, string>;
  expectedName?: string;
}

export interface StackResult {
  applied: boolean;
  summary: string;
}

export async function applyVaultStack(
  options: StackOptions,
): Promise<StackResult> {
  if (await options.portListens(vaultPort)) {
    throw new Error(
      `Port ${vaultPort} on 127.0.0.1 already has a listener. The port forward to the OpenBao service cannot take that port, and the login token would reach the other listener. Stop the process that listens on port ${vaultPort}, then run the proof again.`,
    );
  }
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
  const forwardFailure = running.then(
    () => {
      throw new Error(
        `The port forward to the OpenBao service stopped before the proof ended, so the login token could reach another listener on port ${vaultPort}. Run the proof again, and check that the service ${proofService} exists in namespace ${proofNamespace} on ${proofContext}.`,
      );
    },
    (error: unknown) => {
      throw error;
    },
  );
  forwardFailure.catch(() => undefined);
  try {
    await Promise.race([options.waitForPort(vaultPort), forwardFailure]);
    return await Promise.race([
      planAndApply(options, `http://127.0.0.1:${vaultPort}`, ca),
      forwardFailure,
    ]);
  } finally {
    forward.abort();
  }
}

export function portListens(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

export function planFileOf(stateDirectory: string): string {
  return join(stateDirectory, planName);
}

export function stateFileOf(stateDirectory: string): string {
  return join(stateDirectory, stateName);
}

function secondPlanFileOf(stateDirectory: string): string {
  return join(stateDirectory, "second-plan.tfplan");
}

async function refuseLeftoverChanges(
  calls: ProofCalls,
  env: NodeJS.ProcessEnv,
  chdir: string,
  state: string,
  file: string,
): Promise<void> {
  const again = await calls.raw(
    "tofu",
    [
      chdir,
      "plan",
      "-input=false",
      "-no-color",
      "-detailed-exitcode",
      state,
      `-out=${file}`,
    ],
    { env },
  );
  if (again.code !== 0 && again.code !== 2) {
    throw tofuFailure("the second plan after the apply", again, env);
  }
  const remaining = secondPlanRefusal(
    plannedChanges(
      await calls.tofu("show", env, [chdir, "show", "-json", file]),
    ),
  );
  if (remaining !== undefined) {
    throw new Error(remaining);
  }
}

export function stackShow(
  calls: ProofCalls,
  root: string,
  file: string,
  directory: string = stackDirectory,
): Promise<string> {
  return calls.tofu("show", runEnvironment(), [
    `-chdir=${join(root, directory)}`,
    "show",
    "-json",
    file,
  ]);
}

async function planAndApply(
  options: StackOptions,
  address: string,
  ca: string,
): Promise<StackResult> {
  const env = {
    ...runEnvironment(),
    TERRAFORM_VAULT_SKIP_CHILD_TOKEN: "true",
    TF_DATA_DIR: join(options.stateDirectory, "data"),
    TF_VAR_vault_address: address,
    TF_VAR_expected_cluster_name: options.expectedName ?? expectedClusterName,
    TF_VAR_kubernetes_ca_cert: ca,
    ...extraVariables(options.variables ?? {}),
    VAULT_ADDR: address,
    VAULT_TOKEN: options.token,
  };
  const chdir = `-chdir=${join(options.root, options.directory ?? stackDirectory)}`;
  const state = `-state=${stateFileOf(options.stateDirectory)}`;
  const plan = planFileOf(options.stateDirectory);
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
  await options.checkPlan(plan);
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
      summary: `planned ${changes.length} changes; nothing is applied`,
    };
  }
  await refuseOtherCluster(options, address);
  await calls.tofu("apply", env, [
    chdir,
    "apply",
    "-input=false",
    "-no-color",
    state,
    plan,
  ]);
  await refuseLeftoverChanges(
    calls,
    env,
    chdir,
    state,
    secondPlanFileOf(options.stateDirectory),
  );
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

function extraVariables(
  variables: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(variables).map(([name, value]) => [`TF_VAR_${name}`, value]),
  );
}

function refuseDeletes(changes: PlannedChange[]): void {
  const deletes = changes.filter(({ actions }) => actions.includes("delete"));
  if (deletes.length > 0) {
    throw new Error(
      `The plan deletes or replaces ${deletes.length} object${deletes.length === 1 ? "" : "s"}. The first apply of this stack creates objects only, so this run stops before any write. Read the plan lines above.`,
    );
  }
}
