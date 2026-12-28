import {
  proofReservedPath,
  proofSuborg,
  seededVersion,
  type ProofAnswers,
  type ProofNames,
  type ServerAnswer,
} from "./secrets-api-proof.js";
import type { ProofCluster } from "./secrets-api-proof-cluster.live.js";

export type ProofCall = (
  method: string,
  path: string,
  bearer?: string,
  body?: unknown,
  ifMatch?: string,
) => Promise<ServerAnswer>;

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
  );
  return { reservedDelete, reservedVersionAfterDelete };
}

async function readVersion(
  cluster: ProofCluster,
  names: ProofNames,
  rootToken: string,
): Promise<number | undefined> {
  const answer = await cluster.inPod({
    url: `${names.openBaoAddress}/v1/kore-suborgs/metadata/${proofSuborg}/${proofReservedPath}`,
    method: "GET",
    headers: { "X-Vault-Token": rootToken },
    body: null,
  });
  const parsed = JSON.parse(answer.body) as {
    data?: { current_version?: unknown };
  };
  const version = parsed.data?.current_version;
  return typeof version === "number" ? version : undefined;
}
