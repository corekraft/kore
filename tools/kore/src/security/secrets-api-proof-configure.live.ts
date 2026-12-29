import { proofReservedPath, type ProofNames } from "./secrets-api-proof.js";
import type { ProofCluster } from "./secrets-api-proof-cluster.live.js";
import {
  openBaoSeedRequest,
  openBaoSetupRequests,
  type OpenBaoSetupInput,
} from "./secrets-api-proof-objects.js";
import { openBaoFailure } from "./secrets-api-proof-store.js";

export function configureOpenBao(
  cluster: ProofCluster,
  names: ProofNames,
  rootToken: string,
  seeded: string,
  policy: string,
): Promise<void> {
  return configureOpenBaoWith(cluster, names, rootToken, seeded, { policy });
}

export async function configureOpenBaoWith(
  cluster: ProofCluster,
  names: ProofNames,
  rootToken: string,
  seeded: string,
  setup: OpenBaoSetupInput,
): Promise<void> {
  const requests = [
    ...openBaoSetupRequests(names, setup),
    openBaoSeedRequest(seeded),
    openBaoSeedRequest(seeded, proofReservedPath),
  ];
  for (const request of requests) {
    const answer = await cluster.inPod(
      {
        url: names.openBaoAddress + request.path,
        method: request.method,
        headers: {
          "X-Vault-Token": rootToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request.body),
      },
      names.namespace,
    );
    if (answer.status < 200 || answer.status > 299) {
      throw new Error(
        openBaoFailure(names, request.method, request.path, answer, [
          rootToken,
          seeded,
        ]),
      );
    }
  }
}
