import {
  verdictConfigMap,
  type ConfigMapManifest,
  type VerdictConfigMapInput,
} from "./verdict-configmap.js";

export interface VerdictConfigMapClient {
  createConfigMap(manifest: ConfigMapManifest): Promise<"created" | "exists">;
}

export interface VerdictConfigMapWriter {
  features: Record<string, boolean>;
  client: VerdictConfigMapClient;
}

export type VerdictConfigMapResult =
  | { written: true; name: string }
  | { written: false; reason: "flag-off" | "confirmed" | "exists" };

export async function writeVerdictConfigMap(
  writer: VerdictConfigMapWriter,
  input: VerdictConfigMapInput,
): Promise<VerdictConfigMapResult> {
  if (writer.features["window-verdict-alerts"] !== true) {
    return { written: false, reason: "flag-off" };
  }
  const manifest = verdictConfigMap(input);
  if (manifest === undefined) {
    return { written: false, reason: "confirmed" };
  }
  const outcome = await writer.client.createConfigMap(manifest);
  return outcome === "created"
    ? { written: true, name: manifest.metadata.name }
    : { written: false, reason: "exists" };
}
