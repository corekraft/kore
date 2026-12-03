import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { CommandError, type RunResult, type Runner } from "../runtime/index.js";
import {
  compositionGaps,
  convergeArgs,
  convergeFailure,
} from "./suborg-openbao-compose.live.js";
import {
  externalSecretManifest,
  kvMount,
  newSuborg,
  openbaoAuditFile,
  podExecArgs,
  policyNamesFrom,
  podInput,
  proofLabel,
  proofSuborgs,
  readerServiceAccount,
  suborgAuthRole,
  suborgNamespace,
  suborgSecretPath,
  suborgStore,
} from "./suborg-openbao-proof.live.js";

const pollMs = 15 * 1000;

const settleDeadlineMs = 5 * 60 * 1000;

const composeDeadlineMs = 20 * 60 * 1000;

const koreCli = fileURLToPath(new URL("../cli/cli.js", import.meta.url));

export const sleep = (ms: number) =>
  new Promise((done) => setTimeout(done, ms));

async function settled(run: Promise<RunResult>): Promise<RunResult> {
  try {
    return await run;
  } catch (error) {
    if (error instanceof CommandError) {
      return error.result;
    }
    throw error;
  }
}

export interface Scope {
  runner: Runner;
  base: string[];
  token: string;
}

export async function kubectl(
  { runner, base }: Scope,
  args: readonly string[],
  input?: string,
): Promise<string> {
  const result = await runner.run("kubectl", [...base, ...args], {
    capture: true,
    ...(input === undefined ? {} : { input }),
  });
  if (result.code !== 0) {
    throw new Error(
      `kubectl ${args.join(" ")} failed: ${result.stderr.trim() || result.stdout.trim()}`,
    );
  }
  return result.stdout;
}

export async function exists(
  scope: Scope,
  kind: string,
  name: string,
  namespace?: string,
): Promise<boolean> {
  const result = await settled(
    scope.runner.run(
      "kubectl",
      [
        ...scope.base,
        "get",
        kind,
        name,
        ...(namespace === undefined ? [] : ["-n", namespace]),
        "-o",
        "name",
      ],
      { capture: true },
    ),
  );
  if (result.code === 0) {
    return true;
  }
  if (/NotFound|not found/i.test(result.stderr)) {
    return false;
  }
  throw new Error(
    `kubectl get ${kind} ${name} failed: ${result.stderr.trim()}`,
  );
}

export function bao(
  scope: Scope,
  command: string,
  values: readonly string[] = [],
) {
  return settled(
    scope.runner.run("kubectl", podExecArgs(scope.base, command), {
      capture: true,
      input: podInput(scope.token, values),
    }),
  );
}

export async function configSnapshot(scope: Scope): Promise<string> {
  const listed = await bao(scope, "bao policy list -format=json");
  assert.equal(
    listed.code,
    0,
    `bao policy list failed, so the configuration snapshot cannot be taken: ${listed.stderr.trim()}`,
  );

  const commands = [
    "bao policy list -format=json",
    ...policyNamesFrom(listed.stdout).map(
      (name) => `bao policy read -format=json ${name}`,
    ),
    `bao read -format=json auth/kubernetes/role/${suborgAuthRole}`,
    "bao auth list -format=json",
  ];
  const parts: string[] = [];
  for (const command of commands) {
    const result = await bao(scope, command);
    parts.push(`${command}\n${result.code}\n${result.stdout}`);
  }
  return parts.join("\n");
}

async function readyStatus(
  scope: Scope,
  namespace: string,
  name: string,
): Promise<string | undefined> {
  const status = await kubectl(scope, [
    "get",
    "externalsecret",
    name,
    "-n",
    namespace,
    "-o",
    'jsonpath={.status.conditions[?(@.type=="Ready")].status}',
  ]);
  return status === "" ? undefined : status;
}

async function materialised(
  scope: Scope,
  namespace: string,
  secret: string,
): Promise<string | undefined> {
  if (!(await exists(scope, "secret", secret, namespace))) {
    return undefined;
  }
  const encoded = await kubectl(scope, [
    "get",
    "secret",
    secret,
    "-n",
    namespace,
    "-o",
    "jsonpath={.data.value}",
  ]);
  return Buffer.from(encoded, "base64").toString("utf8");
}

export async function applyAndSettle(
  scope: Scope,
  suborg: string,
  name: string,
  key: string,
  until: "True" | "False",
): Promise<{ status: string | undefined; value: string | undefined }> {
  await kubectl(
    scope,
    ["apply", "-f", "-"],
    externalSecretManifest({ suborg, name, key }),
  );
  const namespace = suborgNamespace(suborg);
  const deadline = Date.now() + settleDeadlineMs;
  let status = await readyStatus(scope, namespace, name);
  while (status !== until && Date.now() < deadline) {
    await sleep(pollMs);
    status = await readyStatus(scope, namespace, name);
  }
  return {
    status,
    value: await materialised(scope, namespace, `${name}-secret`),
  };
}

export async function seedValue(scope: Scope, suborg: string): Promise<string> {
  const value = randomUUID();
  const result = await bao(
    scope,
    `read -r PROOF_VALUE; bao kv put -mount=${kvMount} ${suborgSecretPath(suborg)} value="$PROOF_VALUE" >/dev/null`,
    [value],
  );
  assert.equal(
    result.code,
    0,
    `could not write the proof value at ${kvMount}/${suborgSecretPath(suborg)}: ${result.stderr.trim()}. The KV mount must exist; the pinned OpenTofu vault config owns it (ADR 0207)`,
  );
  return value;
}

export async function auditTail(scope: Scope): Promise<string> {
  const result = await bao(scope, `tail -n 5000 ${openbaoAuditFile}`);
  assert.equal(
    result.code,
    0,
    `could not read ${openbaoAuditFile}: ${result.stderr.trim()}. The audit device must be enabled (ADR 0167)`,
  );
  return result.stdout;
}

export async function composeNewSuborg(
  scope: Scope,
  environment: string,
): Promise<void> {
  const converged = await settled(
    scope.runner.run(process.execPath, convergeArgs(koreCli, environment), {
      capture: false,
      timeoutMs: composeDeadlineMs,
    }),
  );
  assert.equal(converged.code, 0, convergeFailure(environment, converged.code));
  const namespace = suborgNamespace(newSuborg);
  const gaps = compositionGaps({
    namespaceFound: await exists(scope, "namespace", namespace),
    readerFound: await exists(
      scope,
      "serviceaccount",
      readerServiceAccount,
      namespace,
    ),
    storeFound: await exists(
      scope,
      "clustersecretstore",
      suborgStore(newSuborg),
    ),
  });
  assert.deepEqual(gaps, [], `claim four cannot go on:\n${gaps.join("\n")}`);
}

export async function readerAccounts(scope: Scope): Promise<string[]> {
  const found: string[] = [];
  for (const suborg of proofSuborgs) {
    const namespace = suborgNamespace(suborg);
    if (
      await exists(scope, "serviceaccount", readerServiceAccount, namespace)
    ) {
      found.push(namespace);
    }
  }
  return found;
}

export async function cleanup(scope: Scope): Promise<string[]> {
  const leftovers: string[] = [];
  try {
    await kubectl(scope, [
      "delete",
      "externalsecret,secret",
      "-A",
      "-l",
      proofLabel,
      "--ignore-not-found",
    ]);
  } catch (error) {
    leftovers.push(
      `the proof's objects were not deleted: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  for (const suborg of [...proofSuborgs, newSuborg]) {
    const removed = await bao(
      scope,
      `bao kv metadata delete -mount=${kvMount} ${suborgSecretPath(suborg)}`,
    );
    if (removed.code !== 0 && !/No value found/i.test(removed.stderr)) {
      leftovers.push(
        `the proof value at ${kvMount}/${suborgSecretPath(suborg)} was not removed`,
      );
    }
  }
  const revoked = await bao(scope, "bao token revoke -self");
  if (revoked.code !== 0) {
    leftovers.push(
      "the operator token was not revoked: run `bao token revoke -self` with it now, then discard it",
    );
  }
  return leftovers;
}
