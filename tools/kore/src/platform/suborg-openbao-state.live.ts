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

async function answerOf(scope: Scope, command: string): Promise<string> {
  const result = await bao(scope, command);
  if (result.code !== 0) {
    throw new Error(
      `${command} failed, so the configuration snapshot cannot be taken: ${result.stderr.trim()}. ${snapshotRemedy}`,
    );
  }
  return result.stdout;
}

function roleDataOf(command: string, answer: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer);
  } catch {
    parsed = undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("data" in parsed)) {
    throw new Error(
      `${command} did not print a JSON response with data, so the configuration snapshot cannot cover the role. ${snapshotRemedy}`,
    );
  }
  return JSON.stringify(parsed.data);
}

async function roleListing(
  scope: Scope,
): Promise<{ text: string; names: string[] }> {
  const listed = await bao(scope, roleList.command);
  if (listed.code === 0) {
    return { text: listed.stdout, names: roleNamesFrom(listed.stdout) };
  }
  if (/No value found/i.test(listed.stderr)) {
    return { text: "", names: [] };
  }
  throw new Error(
    `${roleList.command} failed, so the configuration snapshot cannot cover the Kubernetes-auth roles: ${listed.stderr.trim()}. ${snapshotRemedy}`,
  );
}

export async function configSnapshot(scope: Scope): Promise<string> {
  const policies = await answerOf(scope, policyList.command);
  const roles = await roleListing(scope);
  const sections = [
    `${policyList.command}\n${policies}`,
    `${roleList.command}\n${roles.text}`,
  ];
  for (const name of policyNamesFrom(policies)) {
    const command = `bao policy read -format=json ${name}`;
    sections.push(`${command}\n${await answerOf(scope, command)}`);
  }
  for (const name of roles.names) {
    const command = `bao read -format=json auth/kubernetes/role/${name}`;
    const data = roleDataOf(command, await answerOf(scope, command));
    sections.push(`${command}\n${data}`);
  }
  for (const command of [
    "bao auth list -format=json",
    "bao secrets list -format=json",
  ]) {
    sections.push(`${command}\n${await answerOf(scope, command)}`);
  }
  return sections.join("\n");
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
