import {
  verdictConfigMap,
  type ConfigMapManifest,
  type VerdictConfigMapInput,
} from "./verdict-configmap.js";

export interface VerdictConfigMapClient {
  createConfigMap(manifest: ConfigMapManifest): Promise<void>;
}

export interface VerdictConfigMapWriter {
  flagOn: boolean;
  client: VerdictConfigMapClient;
}

export type VerdictConfigMapResult =
  | { written: true; name: string }
  | { written: false; reason: "flag-off" | "confirmed" };

export async function writeVerdictConfigMap(
  writer: VerdictConfigMapWriter,
  input: VerdictConfigMapInput,
): Promise<VerdictConfigMapResult> {
  if (!writer.flagOn) {
    return { written: false, reason: "flag-off" };
  }
  const manifest = verdictConfigMap(input);
  if (manifest === undefined) {
    return { written: false, reason: "confirmed" };
  }
  await writer.client.createConfigMap(manifest);
  return { written: true, name: manifest.metadata.name };
}
