import type { RunResult, Runner } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";
import {
  answer,
  auditText,
  madeUpWriteAnswer,
  openBaoAnswer,
  ok,
  type Exchange,
  type MadeUpState,
} from "./secrets-api-proof-run-double.js";
import { proofPartOfKey, proofPartOfValue } from "./secrets-api-proof.js";

export const root = "/work/kore";
export const runId = "0123456789ab";

export interface Scenario {
  namespaceExists?: boolean;
  namespaceLabelled?: boolean;
  buildFails?: boolean;
  leakValue?: boolean;
  bindingSurvivesDelete?: boolean;
  podSurvives?: boolean;
  podStopsOnForeground?: boolean;
  auditMissing?: boolean;
}

export interface Recorded {
  command: string;
  args: readonly string[];
  cwd?: string | undefined;
  input?: string | undefined;
}

interface ClusterState {
  namespace: boolean;
  namespaceLabelled: boolean;
  seeded: string;
  madeUp: MadeUpState;
  deleted: Set<string>;
  podRunning: boolean;
}

function namespaceAs(labelled: boolean): RunResult {
  const labels = labelled ? { [proofPartOfKey]: proofPartOfValue } : {};
  const metadata = { name: "secrets-api-proof", labels };
  return ok(JSON.stringify({ metadata }));
}

function notFound(what: string): RunResult {
  return {
    stdout: "",
    stderr: `Error from server (NotFound): ${what} not found`,
    code: 1,
  };
}

function groupsOf(token: string): string[] {
  const payload = token.split(".")[1] ?? "";
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return (claims as { groups: string[] }).groups;
}

function refusalOf(exchange: Exchange): RunResult | undefined {
  const token = (exchange.headers.Authorization ?? "").replace(/^Bearer /, "");
  if (token === "") {
    return answer(401, { error: "No bearer token." });
  }
  if (!groupsOf(token).includes("proof-writers")) {
    return answer(403, { error: "The token belongs to suborg other." });
  }
  return undefined;
}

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

function runnerDouble(
  calls: Recorded[],
  kubectl: (args: readonly string[], input?: string) => RunResult,
  scenario: Scenario,
): Runner {
  return {
    async run(command, args, options) {
      calls.push({ command, args, cwd: options?.cwd, input: options?.input });
      if (command === "kubectl") {
        return kubectl(args, options?.input);
      }
      if (command === "docker" && args[0] === "build" && scenario.buildFails) {
        return { stdout: "", stderr: "the build stopped", code: 1 };
      }
      return ok();
    },
  };
}

function filesDouble(
  written: Map<string, string>,
  removedDirs: string[],
): ProofFiles {
  return {
    async write(path, text) {
      written.set(path, text);
    },
    async read() {
      return 'path "kore-suborgs/data/proof/*" {}';
    },
    async entries() {
      return [];
    },
    async removeFile() {},
    async removeDir(path) {
      removedDirs.push(path);
    },
  };
}

function bindingAnswer(
  verb: string,
  name: string,
  deleted: Set<string>,
  scenario: Scenario,
): RunResult {
  if (verb === "delete") {
    if (!scenario.bindingSurvivesDelete) {
      deleted.add(name);
    }
    return ok();
  }
  return deleted.has(name) ? notFound(`clusterrolebindings "${name}"`) : ok();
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

function namespaceAnswer(verb: string, state: ClusterState): RunResult {
  if (verb === "get") {
    return state.namespace
      ? namespaceAs(state.namespaceLabelled)
      : notFound(`namespaces "secrets-api-proof"`);
  }
  if (verb === "create") {
    state.namespace = true;
    state.namespaceLabelled = true;
  }
  return ok();
}

function isForegroundDeploymentDelete(args: readonly string[]): boolean {
  return (
    args.includes("delete") &&
    args.includes("deployment") &&
    args.includes("--cascade=foreground")
  );
}

function isPodNameRead(args: readonly string[]): boolean {
  return (
    args.includes("pods") &&
    args.includes("-o") &&
    args[args.indexOf("-o") + 1] === "name"
  );
}

function kubectlAnswer(
  args: readonly string[],
  input: string | undefined,
  scenario: Scenario,
  state: ClusterState,
): RunResult {
  const verb = args[2] ?? "";
  const resource = args[3] ?? "";
  if (isForegroundDeploymentDelete(args) && scenario.podStopsOnForeground) {
    state.podRunning = false;
  }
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
    return namespaceAnswer(verb, state);
  }
  if (resource === "clusterrolebinding") {
    return bindingAnswer(verb, args[4] ?? "", state.deleted, scenario);
  }
  return ok();
}

export function clusterDouble(scenario: Scenario = {}) {
  const calls: Recorded[] = [];
  const written = new Map<string, string>();
  const removedDirs: string[] = [];
  const reports: string[] = [];
  const state: ClusterState = {
    namespace: scenario.namespaceExists ?? false,
    namespaceLabelled: scenario.namespaceExists
      ? (scenario.namespaceLabelled ?? false)
      : false,
    seeded: "",
    madeUp: { readerToken: "" },
    deleted: new Set<string>(),
    podRunning:
      scenario.podSurvives === true || scenario.podStopsOnForeground === true,
  };
  const kubectl = (args: readonly string[], input?: string) =>
    kubectlAnswer(args, input, scenario, state);
  return {
    runner: runnerDouble(calls, kubectl, scenario),
    files: filesDouble(written, removedDirs),
    calls,
    written,
    deleted: state.deleted,
    removedDirs,
    reports,
    namespaceExists: () => state.namespace,
    seeded: () => state.seeded,
  };
}

export type ClusterDouble = ReturnType<typeof clusterDouble>;

export function run(
  double: ClusterDouble,
  report: (line: string) => void = (line) => double.reports.push(line),
) {
  return runSecretsApiProof({
    runner: double.runner,
    root,
    files: double.files,
    report,
    runId,
  });
}

export function commandsOf(double: ClusterDouble): string[] {
  return double.calls.map((call) => [call.command, ...call.args].join(" "));
}
