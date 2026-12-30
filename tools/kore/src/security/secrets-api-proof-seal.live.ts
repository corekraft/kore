import { join } from "node:path";
import { sealKeyIdOf } from "../config/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";

const sealConfigPath =
  "infra/environments/common/values/openbao-memory-seal.yaml";

export async function proofSealKeyId(
  files: ProofFiles,
  root: string,
): Promise<string> {
  const path = join(root, sealConfigPath);
  const layer = JSON.parse(await files.read(path)) as {
    server?: { ha?: { raft?: { config?: string } } };
  };
  const sealKeyId = sealKeyIdOf(layer.server?.ha?.raft?.config);
  if (sealKeyId === undefined) {
    throw new Error(
      `${path} names no current_key_id in its static seal block, so the proof cannot give the server a seal key id. Set current_key_id in that block, then run the proof again.`,
    );
  }
  return sealKeyId;
}
