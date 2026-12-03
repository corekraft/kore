import { type Scope, bao, kubectl } from "./suborg-openbao-cluster.live.js";
import {
  kvMount,
  newSuborg,
  proofLabel,
  proofSuborgs,
  suborgSecretPath,
} from "./suborg-openbao-proof.live.js";
import {
  policyList,
  policyNamesFrom,
  roleList,
  roleNamesFrom,
} from "./suborg-openbao-snapshot.live.js";

const snapshotRemedy =
  "Check that openbao-0 is Ready and unsealed, and that the operator token may list the configuration, then run the proof again";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function roleNames(scope: Scope): Promise<string[]> {
  const listed = await bao(scope, roleList.command);
  if (listed.code === 0) {
    return roleNamesFrom(listed.stdout);
  }
  if (/No value found/i.test(listed.stderr)) {
    return [];
  }
  throw new Error(
    `${roleList.command} failed, so the configuration snapshot cannot cover the Kubernetes-auth roles: ${listed.stderr.trim()}. ${snapshotRemedy}`,
  );
}

export async function configSnapshot(scope: Scope): Promise<string> {
  const listed = await bao(scope, policyList.command);
  if (listed.code !== 0) {
    throw new Error(
      `${policyList.command} failed, so the configuration snapshot cannot be taken: ${listed.stderr.trim()}. ${snapshotRemedy}`,
    );
  }

  const commands = [
    policyList.command,
    ...policyNamesFrom(listed.stdout).map(
      (name) => `bao policy read -format=json ${name}`,
    ),
    roleList.command,
    ...(await roleNames(scope)).map(
      (name) => `bao read -format=json auth/kubernetes/role/${name}`,
    ),
    "bao auth list -format=json",
    "bao secrets list -format=json",
  ];
  const parts: string[] = [];
  for (const command of commands) {
    const result = await bao(scope, command);
    parts.push(`${command}\n${result.code}\n${result.stdout}`);
  }
  return parts.join("\n");
}

async function failureOf(
  scope: Scope,
  command: string,
): Promise<string | undefined> {
  try {
    const result = await bao(scope, command);
    return result.code === 0 ? undefined : result.stderr.trim();
  } catch (error) {
    return messageOf(error);
  }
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
      `the proof's objects were not deleted: ${messageOf(error)}. Delete them by hand with kubectl delete externalsecret,secret -A -l ${proofLabel} --ignore-not-found`,
    );
  }
  for (const suborg of [...proofSuborgs, newSuborg]) {
    const path = suborgSecretPath(suborg);
    const failure = await failureOf(
      scope,
      `bao kv metadata delete -mount=${kvMount} ${path}`,
    );
    if (failure !== undefined && !/No value found/i.test(failure)) {
      leftovers.push(
        `the proof value at ${kvMount}/${path} was not removed: ${failure}. Remove it by hand with bao kv metadata delete -mount=${kvMount} ${path}`,
      );
    }
  }
  const revoke = await failureOf(scope, "bao token revoke -self");
  if (revoke !== undefined) {
    leftovers.push(
      `the operator token was not revoked: ${revoke}. Run bao token revoke -self with it now, then discard it`,
    );
  }
  return leftovers;
}
