import { kubernetesAuthPath } from "./suborg-openbao-snapshot.live.js";

export const openbaoNamespace = "openbao";
export const openbaoPod = "openbao-0";
export const openbaoContainer = "openbao";

export const openbaoAuditFile = "/openbao/audit/audit.log";

export const suborgAuthRole = "kore-suborgs";

export const readerServiceAccount = "kore-secret-reader";

export const kvMount = "kore-suborgs";

export const proofSuborgs = ["proof-one", "proof-two"] as const;
export const newSuborg = "proof-three";

export const suborgNamespace = (name: string): string => name;

export const suborgStore = (name: string): string => `suborg-${name}`;

export const suborgSecretPath = (name: string): string => `${name}/proof`;

export type Verdict = "pass" | "fail" | "pending";

export const claims = {
  own: "a service in proof-one reads its own path through its store",
  refused: "a service in proof-one is refused proof-two's path",
  audited: "the audit device records both requests",
  newSuborg: "proof-three works with no change to OpenBao",
} as const;

export type ClaimId = keyof typeof claims;

export interface Check {
  name: string;
  holds: boolean;
}

export function claimVerdict(
  checks: readonly Pick<Check, "holds">[] | undefined,
): Verdict {
  if (checks === undefined) {
    return "pending";
  }
  if (checks.length === 0) {
    return "fail";
  }
  return checks.every((check) => check.holds) ? "pass" : "fail";
}

export function readOperatorToken(stdin: string): string {
  const token = stdin.split("\n")[0]?.trim() ?? "";
  if (token === "") {
    throw new Error(
      "no operator token on stdin: stream a short-lived token made with `bao operator generate-root` from the recovery shares into this command's stdin; it is never read from a file or an environment variable, and it is revoked after the run",
    );
  }
  return token;
}

export function podExecArgs(
  base: readonly string[],
  command: string,
): string[] {
  return [
    ...base,
    "--namespace",
    openbaoNamespace,
    "exec",
    "-i",
    openbaoPod,
    "--container",
    openbaoContainer,
    "--",
    "/bin/sh",
    "-c",
    `read -r VAULT_TOKEN; export VAULT_TOKEN; ${command}`,
  ];
}

export function podInput(
  token: string,
  values: readonly string[] = [],
): string {
  return [token, ...values].map((line) => `${line}\n`).join("");
}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

export const execMarker = "kore-proof-exec-reached";

export const tokenLookupCommand = `echo ${execMarker}; bao token lookup -format=json`;

export function tokenLookupGap(lookup: ExecResult): string | undefined {
  if (lookup.code === 0) {
    return undefined;
  }
  const cause = lookup.stderr.trim() || lookup.stdout.trim();
  if (!lookup.stdout.startsWith(execMarker)) {
    return `could not exec into ${openbaoPod} in ${openbaoNamespace}: ${cause}. Check that the openbao component is running and its pod is Ready, then run the proof again`;
  }
  if (/permission denied|Code: 403|bad token/i.test(lookup.stderr)) {
    return `OpenBao refused the operator token (${cause}): it has expired or was revoked. Make a fresh short-lived token with \`bao operator generate-root\` from the recovery shares and stream it into the run`;
  }
  return `OpenBao did not answer the token lookup: ${cause}. Unseal it or wait until it is Ready, then run the proof again`;
}

export interface OpenbaoFacts {
  roleFound: boolean;

  kvMountFound: boolean;

  auditDeviceFound: boolean;

  kubernetesAuthFound: boolean;
}

export interface PreflightFacts {
  tokenPresent: boolean;

  newSuborgRecord: boolean;

  readerAccounts: readonly string[];

  tokenLookup: ExecResult;

  openbao: OpenbaoFacts | undefined;
}

export function auditDeviceFound(listJson: string): boolean {
  try {
    const parsed: unknown = JSON.parse(listJson);
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.keys(parsed).length > 0
    );
  } catch {
    return false;
  }
}

export function newSuborgAbsentGaps({
  namespaceFound,
  storeFound,
}: {
  namespaceFound: boolean;
  storeFound: boolean;
}): string[] {
  if (!namespaceFound && !storeFound) {
    return [];
  }
  const present = [
    namespaceFound ? suborgNamespace(newSuborg) : undefined,
    storeFound ? suborgStore(newSuborg) : undefined,
  ].filter((name): name is string => name !== undefined);
  return [
    `${present.join(" and ")} already exists: proof-three is already composed, so the snapshot before its composition would show no change; converge the copy without proof-three first, then add its record and start the run, which composes it`,
  ];
}

export const proofLabel = "platform.kore.dev/proof=suborg-openbao";

export function externalSecretManifest({
  suborg,
  name,
  key,
}: {
  suborg: string;
  name: string;
  key: string;
}): string {
  return [
    "apiVersion: external-secrets.io/v1",
    "kind: ExternalSecret",
    "metadata:",
    `  name: ${name}`,
    `  namespace: ${suborgNamespace(suborg)}`,
    "  labels:",
    `    ${proofLabel.replace("=", ": ")}`,
    "spec:",
    "  refreshInterval: 1m",
    "  secretStoreRef:",
    "    kind: ClusterSecretStore",
    `    name: ${suborgStore(suborg)}`,
    "  target:",
    `    name: ${name}-secret`,
    "  data:",
    "    - secretKey: value",
    "      remoteRef:",
    `        key: ${key}`,
    "        property: value",
    "",
  ].join("\n");
}

export function preflightGaps(facts: PreflightFacts): string[] {
  const gaps: string[] = [];
  if (!facts.tokenPresent) {
    gaps.push(
      "no operator token on stdin: stream the short-lived token from `bao operator generate-root` into this run; it is never read from disk or an environment variable",
    );
  }
  if (!facts.newSuborgRecord) {
    gaps.push(
      `the throwaway copy holds no ${newSuborg} Organization record: add ${newSuborg} to the copy before the run, never to the tracked overlay`,
    );
  }
  for (const name of proofSuborgs) {
    const namespace = suborgNamespace(name);
    if (!facts.readerAccounts.includes(namespace)) {
      gaps.push(
        `the ${readerServiceAccount} ServiceAccount is missing from ${namespace}: the suborg composition (#1595) creates it, so this run waits for #1595`,
      );
    }
  }
  if (facts.tokenPresent) {
    gaps.push(...openbaoGaps(facts.tokenLookup, facts.openbao));
  }
  return gaps;
}

function openbaoGaps(
  tokenLookup: ExecResult,
  facts: OpenbaoFacts | undefined,
): string[] {
  const access = tokenLookupGap(tokenLookup);
  if (access !== undefined) {
    return [access];
  }
  if (facts === undefined) {
    return [
      "the kore-suborgs role, the Kubernetes auth method, the KV mount and the audit device were not checked after the token lookup passed; the run fails closed rather than start on unknown prerequisites",
    ];
  }
  const gaps: string[] = [];
  if (!facts.roleFound) {
    gaps.push(
      `the ${suborgAuthRole} Kubernetes-auth role is missing from OpenBao: the pinned OpenTofu vault provider owns it (ADR 0212), and its config lands with #1595`,
    );
  }
  if (!facts.kubernetesAuthFound) {
    gaps.push(
      `the Kubernetes auth method at ${kubernetesAuthPath} is missing from OpenBao: self-initialization does not enable it, and the pinned OpenTofu vault config owns it (ADR 0207), so its config lands with #1595`,
    );
  }
  if (!facts.auditDeviceFound) {
    gaps.push(
      "no audit device is enabled in OpenBao: the server configuration declares the file audit device only in an `audit` block of infra/environments/vps/values/openbao.yaml, and the local values have no such block, so the openbao component's server configuration owns the gap (ADR 0167); the claim that the audit device records both requests cannot run without it",
    );
  }
  if (!facts.kvMountFound) {
    gaps.push(
      `the ${kvMount}/ KV mount is missing from OpenBao: the server configuration declares only the audit device, and the pinned OpenTofu vault config owns the mount (the decision Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>/proof in it, at https://github.com/corekraft/kore/blob/main/docs/domains/secrets/decisions/0390-suborg-secrets-live-in-their-own-kv-mount-kore-suborgs-and-the-live-proof-reads-name-proof-in-it.md), so its config lands with the ticket Switch platform-secrets to OpenBao on vps through a provider value behind a dark flag (https://github.com/corekraft/kore/issues/1595)`,
    );
  }
  return gaps;
}

export function openbaoAnswer(result: ExecResult, command: string): string {
  if (result.code === 0) {
    return result.stdout;
  }
  const cause = result.stderr.trim() || result.stdout.trim();
  throw new Error(
    `${command} failed while the preflight reads OpenBao's prerequisites: ${cause}. Check that openbao-0 is Ready and unsealed, and that the operator token may read the configuration, then run the proof again`,
  );
}

export function roleAnswer(
  result: ExecResult,
  command: string,
): string | undefined {
  if (result.code !== 0 && /No value found/i.test(result.stderr)) {
    return undefined;
  }
  return openbaoAnswer(result, command);
}

export function auditHas(
  log: string,
  {
    path,
    denied,
    operation,
  }: { path: string; denied: boolean; operation: string },
): boolean {
  return log.split("\n").some((line) => {
    if (line.trim() === "") {
      return false;
    }
    let entry: unknown;
    try {
      entry = JSON.parse(line);
    } catch {
      return false;
    }
    if (typeof entry !== "object" || entry === null) {
      return false;
    }
    const request = "request" in entry ? entry.request : undefined;
    const requestPath =
      typeof request === "object" && request !== null && "path" in request
        ? request.path
        : undefined;
    const requestOperation =
      typeof request === "object" && request !== null && "operation" in request
        ? request.operation
        : undefined;
    if (requestPath !== path || requestOperation !== operation) {
      return false;
    }
    const error = "error" in entry ? entry.error : undefined;
    const isDenied =
      typeof error === "string" && error.includes("permission denied");
    return denied === isDenied;
  });
}
