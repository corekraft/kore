import type { RunResult, Runner } from "../runtime/index.js";
import { proofNames } from "./secrets-api-proof.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";
import { ok } from "./secrets-api-proof-run-double.js";
import {
  dockerListingAnswer,
  filesDouble,
} from "./secrets-api-proof-run-fake-fixtures.js";
import {
  kubectlAnswer,
  type ClusterState,
  type Scenario,
} from "./secrets-api-proof-run-kubectl.js";

export type { Scenario };

export const root = "/work/kore";
export const runId = "0123456789ab";
export const namespace = proofNames(runId).namespace;

export interface Recorded {
  command: string;
  args: readonly string[];
  cwd?: string | undefined;
  input?: string | undefined;
}

function runnerDouble(
  calls: Recorded[],
  kubectl: (args: readonly string[], input?: string) => RunResult,
  scenario: Scenario,
  state: ClusterState,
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
      if (command === "git" && args[0] === "rev-parse") {
        return ok(`${scenario.shortCommit ?? runId}\n`);
      }
      if (command === "docker") {
        const listing = dockerListingAnswer(
          args,
          scenario,
          state.imported,
          `docker.io/kore-proof/secrets-api:${runId}`,
        );
        if (listing !== undefined) {
          return listing;
        }
      }
      if (command === "k3d" && args[0] === "image" && args[1] === "import") {
        state.imported = true;
      }
      return ok();
    },
  };
}

export function clusterDouble(scenario: Scenario = {}) {
  const calls: Recorded[] = [];
  const written = new Map<string, string>();
  const removedDirs: string[] = [];
  const reports: string[] = [];
  const state: ClusterState = {
    namespace: scenario.namespaceExists ?? false,
    namespaceName: namespace,
    namespaceLabelled: scenario.namespaceExists
      ? (scenario.namespaceLabelled ?? false)
      : false,
    seeded: "",
    madeUp: { readerToken: "" },
    deleted: new Set<string>(),
    podRunning:
      scenario.podSurvives === true || scenario.podStopsOnForeground === true,
    imported: false,
    rootToken: "",
  };
  const kubectl = (args: readonly string[], input?: string) =>
    kubectlAnswer(args, input, scenario, state);
  return {
    runner: runnerDouble(calls, kubectl, scenario, state),
    files: filesDouble(written, removedDirs),
    calls,
    written,
    deleted: state.deleted,
    removedDirs,
    reports,
    namespaceExists: () => state.namespace,
    seeded: () => state.seeded,
    rootToken: () => state.rootToken,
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

export function runWithoutRunId(
  double: ClusterDouble,
  report: (line: string) => void = (line) => double.reports.push(line),
) {
  return runSecretsApiProof({
    runner: double.runner,
    root,
    files: double.files,
    report,
  });
}

export function commandsOf(double: ClusterDouble): string[] {
  return double.calls.map((call) => [call.command, ...call.args].join(" "));
}
