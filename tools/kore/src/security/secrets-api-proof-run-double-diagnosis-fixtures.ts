import type { RunResult } from "../runtime/index.js";
import type { ProofRunScenario } from "./secrets-api-proof-run-double-fixtures.js";

interface OverrideState {
  podRunning: boolean;
  rootToken: string;
}

function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

export function dockerListingAnswer(
  args: readonly string[],
  scenario: ProofRunScenario,
  importedImage: string,
): RunResult | undefined {
  if (args[0] !== "exec" || !args.includes("ls")) {
    return undefined;
  }
  if (importedImage === "") {
    return ok();
  }
  const own = `docker.io/${importedImage}`;
  const listed = scenario.nodeImagesAfterImport ?? [own];
  return ok(listed.join("\n"));
}

function capturedRootToken(
  verb: string,
  input: string | undefined,
): string | undefined {
  if (verb !== "create" || input === undefined) {
    return undefined;
  }
  const parsed = JSON.parse(input) as {
    items?: { kind?: string; stringData?: Record<string, string> }[];
  };
  return parsed.items?.find((item) => item.kind === "Secret")?.stringData?.[
    "root-token"
  ];
}

function rolloutFailure(
  args: readonly string[],
  waitFails: ProofRunScenario["waitFails"],
): RunResult | undefined {
  if (
    waitFails === undefined ||
    !args.includes("rollout") ||
    !args.includes("status") ||
    !args.includes(`deployment/${waitFails}`)
  ) {
    return undefined;
  }
  return {
    stdout: "",
    stderr: `error: timed out waiting for the condition on deployments/${waitFails}`,
    code: 1,
  };
}

function diagnosisAnswer(
  args: readonly string[],
  scenario: ProofRunScenario,
  rootToken: string,
): RunResult | undefined {
  if (!args.includes("describe") && !args.includes("events")) {
    return undefined;
  }
  if (args.includes("events")) {
    return ok("events of namespace secrets-api-proof are listed\n");
  }
  if (args.includes("pods")) {
    if (scenario.diagnosisReadFails) {
      return { stdout: "", stderr: "pod describe failed", code: 1 };
    }
    const selector = args[args.length - 1] ?? "";
    const deployment = selector.split("=").pop() ?? "";
    return ok(`pods of deployment ${deployment} are described\n`);
  }
  const deployment = args[args.indexOf("deployment") + 1] ?? "";
  const madeUpJwt = ["eyJx", "y", "z"].join(".");
  const leaked = scenario.leakSecretsInDiagnosis
    ? ` with token ${rootToken} and JWT ${madeUpJwt}`
    : "";
  return ok(`deployment ${deployment} is described${leaked}\n`);
}

export function applyKubectlOverrides(
  args: readonly string[],
  input: string | undefined,
  scenario: ProofRunScenario,
  state: OverrideState,
): RunResult | undefined {
  const rootToken = capturedRootToken(args[2] ?? "", input);
  if (rootToken !== undefined) {
    state.rootToken = rootToken;
  }
  if (
    args.includes("delete") &&
    args.includes("deployment") &&
    args.includes("--cascade=foreground") &&
    scenario.podStopsOnForeground
  ) {
    state.podRunning = false;
  }
  const rollout = rolloutFailure(args, scenario.waitFails);
  if (rollout !== undefined) {
    return rollout;
  }
  return diagnosisAnswer(args, scenario, state.rootToken);
}
