import type { RunResult } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import {
  openBaoImage,
  proofPartOfKey,
  proofPartOfValue,
} from "./secrets-api-proof.js";
import { answer, ok, type Exchange } from "./secrets-api-proof-run-double.js";

export interface RunScenarioOptions {
  nodeImagesAfterImport?: string[];
  waitFails?: "openbao" | "proof-client" | "secrets-api";
  diagnosisReadFails?: boolean;
  leakSecretsInDiagnosis?: boolean;
}

export function namespaceAs(labelled: boolean): RunResult {
  const labels = labelled ? { [proofPartOfKey]: proofPartOfValue } : {};
  const metadata = { name: "secrets-api-proof", labels };
  return ok(JSON.stringify({ metadata }));
}

export function notFound(what: string): RunResult {
  return {
    stdout: "",
    stderr: `Error from server (NotFound): ${what} not found`,
    code: 1,
  };
}

export function filesDouble(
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

function groupsOf(token: string): string[] {
  const payload = token.split(".")[1] ?? "";
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return (claims as { groups: string[] }).groups;
}

export function refusalOf(exchange: Exchange): RunResult | undefined {
  const token = (exchange.headers.Authorization ?? "").replace(/^Bearer /, "");
  if (token === "") {
    return answer(401, { error: "No bearer token." });
  }
  if (!groupsOf(token).includes("proof-writers")) {
    return answer(403, { error: "The token belongs to suborg other." });
  }
  return undefined;
}

export function isForegroundDeploymentDelete(args: readonly string[]): boolean {
  return (
    args.includes("delete") &&
    args.includes("deployment") &&
    args.includes("--cascade=foreground")
  );
}

export function isPodNameRead(args: readonly string[]): boolean {
  return (
    args.includes("pods") &&
    args.includes("-o") &&
    args[args.indexOf("-o") + 1] === "name"
  );
}

export function dockerListingAnswer(
  args: readonly string[],
  scenario: RunScenarioOptions,
  imported: boolean,
  ownImage: string,
): RunResult | undefined {
  if (args[0] !== "exec" || !args.includes("ls")) {
    return undefined;
  }
  const listed = imported
    ? (scenario.nodeImagesAfterImport ?? [openBaoImage, ownImage])
    : [openBaoImage];
  return ok(listed.join("\n"));
}

export function capturedRootToken(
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

export function rolloutFailure(
  args: readonly string[],
  waitFails: RunScenarioOptions["waitFails"],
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

export function diagnosisAnswer(
  args: readonly string[],
  scenario: RunScenarioOptions,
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
  const leaked = scenario.leakSecretsInDiagnosis
    ? ` with token ${rootToken} and JWT eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJwcm9vZiJ9.c2lnbmF0dXJl`
    : "";
  return ok(`deployment ${deployment} is described${leaked}\n`);
}
