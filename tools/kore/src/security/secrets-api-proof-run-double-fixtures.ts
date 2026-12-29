import type { RunResult, Runner } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import {
  proofNamespace,
  proofPartOfKey,
  proofPartOfValue,
} from "./secrets-api-proof.js";
import {
  applyKubectlOverrides,
  dockerListingAnswer,
} from "./secrets-api-proof-run-double-diagnosis-fixtures.js";

export interface ProofRunScenario {
  namespaceExists?: boolean;
  namespaceLabelled?: boolean;
  buildFails?: boolean;
  leakValue?: boolean;
  bindingSurvivesDelete?: boolean;
  podSurvives?: boolean;
  podStopsOnForeground?: boolean;
  nodeImagesAfterImport?: string[];
  waitFails?: "openbao" | "proof-client" | "secrets-api";
  diagnosisReadFails?: boolean;
  leakSecretsInDiagnosis?: boolean;
}

export interface RecordedCall {
  command: string;
  args: readonly string[];
  cwd?: string | undefined;
  input?: string | undefined;
}

interface Exchange {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

interface RunState {
  namespace: boolean;
  namespaceCreated: boolean;
  seeded: string;
  podRunning: boolean;
  importedImage: string;
  rootToken: string;
}

function okResult(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function namespacedResult(labelled: boolean): RunResult {
  const labels = labelled ? { [proofPartOfKey]: proofPartOfValue } : {};
  return okResult(
    JSON.stringify({ metadata: { name: proofNamespace, labels } }),
  );
}

function notFoundResource(what: string): RunResult {
  return {
    stdout: "",
    stderr: `Error from server (NotFound): ${what} not found`,
    code: 1,
  };
}

function serverJson(status: number, body: unknown): RunResult {
  return okResult(JSON.stringify({ status, body: JSON.stringify(body) }));
}

function groupsOf(token: string): string[] {
  const payload = token.split(".")[1] ?? "";
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return (claims as { groups: string[] }).groups;
}

function refusalOf(exchange: Exchange): RunResult | undefined {
  const token = (exchange.headers.Authorization ?? "").replace(/^Bearer /, "");
  if (token === "") {
    return serverJson(401, { error: "No bearer token." });
  }
  if (!groupsOf(token).includes("proof-writers")) {
    return serverJson(403, { error: "The token belongs to suborg other." });
  }
  return undefined;
}

function serverAnswer(
  exchange: Exchange,
  scenario: ProofRunScenario,
  seeded: string,
): RunResult {
  const path = new URL(exchange.url).pathname;
  if (!path.startsWith("/v1/suborgs/proof/secrets")) {
    return serverJson(404, {});
  }
  const refused = refusalOf(exchange);
  if (refused !== undefined) {
    return refused;
  }
  if (exchange.method === "DELETE" && path.includes("/kore-api-tokens/")) {
    return serverJson(400, {
      error:
        "That service name starts with kore-, which the platform reserves for API tokens.",
    });
  }
  if (exchange.method === "PUT") {
    return serverJson(409, {
      error:
        "The first application value of this environment waits for facts that the record does not show: `restoreDrillPassed`, `snapshotJobRan`, `offBoxCopiesConfirmed`.",
    });
  }
  const secret = { name: "billing/api-key", versions: [1] };
  return serverJson(200, {
    secrets: [scenario.leakValue ? { ...secret, value: seeded } : secret],
  });
}

function runnerDouble(
  calls: RecordedCall[],
  kubectl: (args: readonly string[], input?: string) => RunResult,
  scenario: ProofRunScenario,
  state: RunState,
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
      if (command === "helm" && scenario.waitFails === "secrets-api") {
        return {
          stdout: "",
          stderr:
            "Error: failed to become ready: deployment secrets-api did not become ready",
          code: 1,
        };
      }
      if (command === "docker") {
        const listing = dockerListingAnswer(
          args,
          scenario,
          state.importedImage,
        );
        if (listing !== undefined) {
          return listing;
        }
      }
      if (command === "k3d" && args[0] === "image" && args[1] === "import") {
        state.importedImage = args[2] ?? "";
      }
      return okResult();
    },
  };
}

function runFilesDouble(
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
  scenario: ProofRunScenario,
): RunResult {
  if (verb === "delete") {
    if (!scenario.bindingSurvivesDelete) {
      deleted.add(name);
    }
    return okResult();
  }
  return deleted.has(name)
    ? notFoundResource(`clusterrolebindings "${name}"`)
    : okResult();
}

function execAnswer(
  input: string | undefined,
  scenario: ProofRunScenario,
  state: RunState,
): RunResult {
  const exchange = JSON.parse(input ?? "{}") as Exchange;
  if (exchange.url.includes("/v1/suborgs/")) {
    return serverAnswer(exchange, scenario, state.seeded);
  }
  if (exchange.url.includes("/v1/kore-suborgs/metadata/")) {
    return serverJson(200, { data: { current_version: 1 } });
  }
  if (exchange.url.includes("/v1/kore-suborgs/data/")) {
    const body = JSON.parse(exchange.body ?? "{}") as {
      data: { value: string };
    };
    state.seeded = body.data.value;
  }
  return okResult(JSON.stringify({ status: 204, body: "" }));
}

function namespaceAnswer(
  verb: string,
  scenario: ProofRunScenario,
  state: RunState,
): RunResult {
  if (verb === "get") {
    return state.namespace
      ? namespacedResult(
          state.namespaceCreated ||
            scenario.namespaceLabelled === true ||
            !scenario.namespaceExists,
        )
      : notFoundResource(`namespaces "${proofNamespace}"`);
  }
  state.namespace = verb === "create";
  state.namespaceCreated = verb === "create";
  return okResult();
}

function kubectlAnswer(
  args: readonly string[],
  input: string | undefined,
  scenario: ProofRunScenario,
  state: RunState,
  deleted: Set<string>,
): RunResult {
  const override = applyKubectlOverrides(args, input, scenario, state);
  if (override !== undefined) {
    return override;
  }
  const verb = args[2] ?? "";
  const resource = args[3] ?? "";
  if (args.includes("exec")) {
    return execAnswer(input, scenario, state);
  }
  if (args.includes("logs")) {
    return okResult(
      "The secrets API listens on port 8080. The flag secrets-api is on.\n",
    );
  }
  if (
    args.includes("pods") &&
    args.includes("-o") &&
    args[args.indexOf("-o") + 1] === "name"
  ) {
    return okResult(state.podRunning ? "pod/secrets-api-0123456789ab\n" : "");
  }
  if (resource === "namespace" || input?.includes('"kind":"Namespace"')) {
    return namespaceAnswer(verb, scenario, state);
  }
  if (resource === "clusterrolebinding") {
    return bindingAnswer(verb, args[4] ?? "", deleted, scenario);
  }
  return okResult();
}

export function clusterDouble(scenario: ProofRunScenario = {}) {
  const calls: RecordedCall[] = [];
  const written = new Map<string, string>();
  const removedDirs: string[] = [];
  const reports: string[] = [];
  const deleted = new Set<string>();
  const state: RunState = {
    namespace: scenario.namespaceExists ?? false,
    namespaceCreated: false,
    seeded: "",
    podRunning:
      scenario.podSurvives === true || scenario.podStopsOnForeground === true,
    importedImage: "",
    rootToken: "",
  };
  const runner = runnerDouble(
    calls,
    (args, input) => kubectlAnswer(args, input, scenario, state, deleted),
    scenario,
    state,
  );
  const files = runFilesDouble(written, removedDirs);
  return {
    runner,
    files,
    calls,
    written,
    removedDirs,
    reports,
    deleted,
    namespaceExists: () => state.namespace,
    seeded: () => state.seeded,
    rootToken: () => state.rootToken,
  };
}
