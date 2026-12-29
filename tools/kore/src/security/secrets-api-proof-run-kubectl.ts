import type { RunResult } from "../runtime/index.js";
import {
  answer,
  auditText,
  madeUpWriteAnswer,
  openBaoAnswer,
  ok,
  type Exchange,
  type MadeUpState,
} from "./secrets-api-proof-run-double.js";
import {
  capturedRootToken,
  diagnosisAnswer,
  isForegroundDeploymentDelete,
  isPodNameRead,
  namespaceAs,
  notFound,
  refusalOf,
  rolloutFailure,
  type RunScenarioOptions,
} from "./secrets-api-proof-run-fake-fixtures.js";

export interface Scenario extends RunScenarioOptions {
  namespaceExists?: boolean;
  namespaceLabelled?: boolean;
  oldNamespaceExists?: boolean;
  oldNamespaceLabelled?: boolean;
  shortCommit?: string;
  buildFails?: boolean;
  leakValue?: boolean;
  bindingSurvivesDelete?: boolean;
  podSurvives?: boolean;
  podStopsOnForeground?: boolean;
  auditMissing?: boolean;
}

export interface ClusterState {
  namespace: boolean;
  namespaceName: string;
  namespaceLabelled: boolean;
  seeded: string;
  madeUp: MadeUpState;
  deleted: Set<string>;
  podRunning: boolean;
  imported: boolean;
  rootToken: string;
}

const oldNamespace = "secrets-api-proof";

function serverAnswer(
  exchange: Exchange,
  scenario: Scenario,
  seeded: string,
): RunResult {
  const path = new URL(exchange.url).pathname;
  if (!path.startsWith("/v1/suborgs/proof/secrets")) {
    return answer(404, {});
  }
  const refused = refusalOf(exchange);
  if (refused !== undefined) {
    return refused;
  }
  if (exchange.method === "DELETE" && path.includes("/kore-api-tokens/")) {
    return answer(400, {
      error:
        "That service name starts with kore-, which the platform reserves for API tokens.",
    });
  }
  if (exchange.method === "PUT") {
    return answer(409, {
      error:
        "The first application value of this environment waits for facts that the record does not show: `restoreDrillPassed`, `snapshotJobRan`, `offBoxCopiesConfirmed`.",
    });
  }
  const secret = { name: "billing/api-key", versions: [1] };
  return answer(200, {
    secrets: [scenario.leakValue ? { ...secret, value: seeded } : secret],
  });
}

function bindingAnswer(
  verb: string,
  name: string,
  state: ClusterState,
  scenario: Scenario,
): RunResult {
  if (verb === "delete") {
    if (!scenario.bindingSurvivesDelete) {
      state.deleted.add(name);
    }
    return ok();
  }
  return state.deleted.has(name)
    ? notFound(`clusterrolebindings "${name}"`)
    : ok();
}

function execAnswer(
  input: string | undefined,
  scenario: Scenario,
  state: ClusterState,
): RunResult {
  const exchange = JSON.parse(input ?? "{}") as Exchange;
  if (exchange.url.includes("/v1/suborgs/")) {
    if (
      exchange.method === "PUT" &&
      exchange.url.endsWith("/made-up-proof-value")
    ) {
      return refusalOf(exchange) ?? madeUpWriteAnswer(exchange, state.madeUp);
    }
    return serverAnswer(exchange, scenario, state.seeded);
  }
  const openBao = openBaoAnswer(exchange, state.madeUp);
  if (openBao !== undefined) {
    return openBao;
  }
  if (exchange.url.includes("/v1/kore-suborgs/metadata/")) {
    return answer(200, { data: { current_version: 1 } });
  }
  if (exchange.url.includes("/v1/kore-suborgs/data/")) {
    const body = JSON.parse(exchange.body ?? "{}") as {
      data: { value: string };
    };
    state.seeded = body.data.value;
  }
  return ok(JSON.stringify({ status: 204, body: "" }));
}

function namespaceAnswer(
  verb: string,
  args: readonly string[],
  state: ClusterState,
  scenario: Scenario,
): RunResult {
  if (verb === "get") {
    const requested = args[4] ?? "";
    if (requested === oldNamespace) {
      return scenario.oldNamespaceExists
        ? namespaceAs(scenario.oldNamespaceLabelled ?? true, oldNamespace)
        : notFound(`namespaces "${oldNamespace}"`);
    }
    return state.namespace
      ? namespaceAs(state.namespaceLabelled, state.namespaceName)
      : notFound(`namespaces "${state.namespaceName}"`);
  }
  if (verb === "create") {
    state.namespace = true;
    state.namespaceLabelled = true;
  }
  return ok();
}

function applyKubectlOverrides(
  args: readonly string[],
  input: string | undefined,
  scenario: Scenario,
  state: ClusterState,
): RunResult | undefined {
  const rootToken = capturedRootToken(args[2] ?? "", input);
  if (rootToken !== undefined) {
    state.rootToken = rootToken;
  }
  if (isForegroundDeploymentDelete(args) && scenario.podStopsOnForeground) {
    state.podRunning = false;
  }
  const rollout = rolloutFailure(args, scenario.waitFails);
  if (rollout !== undefined) {
    return rollout;
  }
  return diagnosisAnswer(args, scenario, state.rootToken, state.namespaceName);
}

export function kubectlAnswer(
  args: readonly string[],
  input: string | undefined,
  scenario: Scenario,
  state: ClusterState,
): RunResult {
  const override = applyKubectlOverrides(args, input, scenario, state);
  if (override !== undefined) {
    return override;
  }
  const verb = args[2] ?? "";
  const resource = args[3] ?? "";
  if (args.includes("cat")) {
    return auditText(scenario.auditMissing ?? false);
  }
  if (args.includes("exec")) {
    return execAnswer(input, scenario, state);
  }
  if (args.includes("logs")) {
    return ok(
      "The secrets API listens on port 8080. The flag secrets-api is on.\n",
    );
  }
  if (isPodNameRead(args)) {
    return ok(state.podRunning ? "pod/secrets-api-0123456789ab\n" : "");
  }
  if (resource === "namespace" || input?.includes('"kind":"Namespace"')) {
    return namespaceAnswer(verb, args, state, scenario);
  }
  if (resource === "clusterrolebinding") {
    return bindingAnswer(verb, args[4] ?? "", state, scenario);
  }
  return ok();
}
