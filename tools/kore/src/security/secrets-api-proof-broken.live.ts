import type {
  BrokenBodyAnswers,
  ProofNames,
  ServerAnswer,
} from "./secrets-api-proof.js";
import type { ProofCluster } from "./secrets-api-proof-cluster.live.js";

export async function breakBodyAndList(
  cluster: ProofCluster,
  names: ProofNames,
  paths: { writer: string; secret: string; secrets: string },
  call: (
    method: string,
    path: string,
    bearer?: string,
  ) => Promise<ServerAnswer>,
): Promise<BrokenBodyAnswers> {
  const restartsBefore = await cluster.serverRestarts();
  await cluster.breakBodyInPod({
    url: names.serverAddress + paths.secret,
    method: "PUT",
    headers: {
      Authorization: `Bearer ${paths.writer}`,
      "Content-Type": "application/json",
    },
    declaredBytes: 1024,
    partialBody: '{"value":"',
  });
  const list = await call("GET", paths.secrets, paths.writer);
  const restartsAfter = await cluster.serverRestarts();
  return { list, restartsBefore, restartsAfter };
}
