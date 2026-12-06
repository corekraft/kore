import { FlagError } from "./overlay.js";
import {
  renderVerdictConfigMap,
  verdictConfigMapName,
  type VerdictConfigMapInput,
} from "./verdict-configmap.js";

export const VERDICT_MANIFEST_DIR = "infra/window-verdicts";

const ENVIRONMENT = /^[a-z][a-z0-9-]*$/;

export interface VerdictManifestStore {
  read(path: string): Promise<string | undefined>;
  write(path: string, content: string): Promise<void>;
}

export interface VerdictManifestWriter {
  features: Record<string, boolean>;
  store: VerdictManifestStore;
}

export type VerdictManifestInput = VerdictConfigMapInput & {
  environment: string;
};

export type VerdictManifestResult =
  | { written: true; path: string; replaced: boolean }
  | { written: false; reason: "flag-off" | "confirmed" | "unchanged" };

export function verdictManifestPath(environment: string, name: string): string {
  if (!ENVIRONMENT.test(environment)) {
    throw new FlagError(
      `the environment ${environment} is not a lowercase name (letters, digits and '-', starting with a letter); name the environment as its overlay does, then rerun.`,
    );
  }
  return `${VERDICT_MANIFEST_DIR}/${environment}/${name}.yaml`;
}

export async function writeVerdictManifest(
  writer: VerdictManifestWriter,
  input: VerdictManifestInput,
): Promise<VerdictManifestResult> {
  if (writer.features["window-verdict-alerts"] !== true) {
    return { written: false, reason: "flag-off" };
  }
  const content = renderVerdictConfigMap(input);
  if (content === undefined) {
    return { written: false, reason: "confirmed" };
  }
  const name = verdictConfigMapName(
    input.verdict,
    input.app,
    input.flag,
    input.window,
    input.start,
  );
  const path = verdictManifestPath(input.environment, name);
  const existing = await writer.store.read(path);
  if (existing === content) {
    return { written: false, reason: "unchanged" };
  }
  await writer.store.write(path, content);
  return { written: true, path, replaced: existing !== undefined };
}
