import {
  proofReservedPath,
  proofSecretPath,
  proofSuborg,
  seededVersion,
  type ProofAnswers,
  type ProofNames,
  type ServerAnswer,
} from "./secrets-api-proof.js";
import type { ProofCluster } from "./secrets-api-proof-cluster.live.js";
import { openBaoFailure } from "./secrets-api-proof-store.js";

export type ProofCall = (
  method: string,
  path: string,
  bearer?: string,
  body?: unknown,
  ifMatch?: string,
) => Promise<ServerAnswer>;

interface WriteGateInput {
  cluster: ProofCluster;
  names: ProofNames;
  call: ProofCall;
  writer: string;
  rootToken: string;
  secret: string;
  value: string;
}

export async function askWriteGate(
  input: WriteGateInput,
): Promise<
  Pick<
    ProofAnswers,
    "writeGate" | "writeGateVersionBefore" | "writeGateVersionAfter"
  >
> {
  const { cluster, names, call, writer, rootToken, secret, value } = input;
  const writeGateVersionBefore = await readVersion(
    cluster,
    names,
    rootToken,
    proofSecretPath,
    [value],
  );
  const writeGate = await call("PUT", secret, writer, { value });
  const writeGateVersionAfter = await readVersion(
    cluster,
    names,
    rootToken,
    proofSecretPath,
    [value],
  );
  return { writeGate, writeGateVersionBefore, writeGateVersionAfter };
}

export async function askReservedDelete(
  cluster: ProofCluster,
  names: ProofNames,
  call: ProofCall,
  writer: string,
  rootToken: string,
): Promise<
  Pick<ProofAnswers, "reservedDelete" | "reservedVersionAfterDelete">
> {
  const reservedDelete = await call(
    "DELETE",
    `/v1/suborgs/${proofSuborg}/secrets/${proofReservedPath}`,
    writer,
    undefined,
    String(seededVersion),
  );
  const reservedVersionAfterDelete = await readVersion(
    cluster,
    names,
    rootToken,
    proofReservedPath,
  );
  return { reservedDelete, reservedVersionAfterDelete };
}

export async function readVersion(
  cluster: ProofCluster,
  names: ProofNames,
  rootToken: string,
  secretPath: string,
  secrets: readonly string[] = [],
): Promise<number | undefined> {
  const path = `/v1/kore-suborgs/metadata/${proofSuborg}/${secretPath}`;
  const answer = await cluster.inPod(
    {
      url: `${names.openBaoAddress}${path}`,
      method: "GET",
      headers: { "X-Vault-Token": rootToken },
      body: null,
    },
    names.namespace,
  );
  if (answer.status < 200 || answer.status > 299) {
    throw new Error(
      openBaoFailure(names, "GET", path, answer, [rootToken, ...secrets]),
    );
  }
  const parsed = JSON.parse(answer.body) as {
    data?: { current_version?: unknown };
  };
  const version = parsed.data?.current_version;
  return typeof version === "number" ? version : undefined;
}
