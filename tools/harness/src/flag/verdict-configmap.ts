import type { ActivationWindow, Verdict } from "./activation-verdict-types.js";
import { FlagError } from "./overlay.js";

export const VERDICT_CONFIGMAP_NAMESPACE = "observability";

const NAME_LIMIT = 253;
const DNS_SUBDOMAIN = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;

export interface VerdictConfigMapInput {
  verdict: Verdict;
  app: string;
  flag: string;
  window: ActivationWindow["kind"];
  start: string;
  record: string;
}

export interface ConfigMapManifest {
  apiVersion: "v1";
  kind: "ConfigMap";
  metadata: { name: string; namespace: string };
  data: { record: string };
}

export function windowStartToken(start: string): string {
  const time = Date.parse(start);
  if (!Number.isFinite(time)) {
    throw new FlagError(
      `the window start ${start} is not a time; record the window's start as an ISO 8601 time, the same as its outcome record's file name, then rerun.`,
    );
  }
  return new Date(time)
    .toISOString()
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

export function verdictConfigMapName(
  outcome: Verdict,
  app: string,
  flag: string,
  window: ActivationWindow["kind"],
  start: string,
): string {
  const token = windowStartToken(start);
  const name = `kore-window-verdict-${outcome}-${app}-${flag}-${token}-${window}`;
  if (name.length > NAME_LIMIT || !DNS_SUBDOMAIN.test(name)) {
    throw new FlagError(
      `the verdict ConfigMap name ${name} is not a valid Kubernetes name (lowercase letters, digits, '-' and '.', at most ${NAME_LIMIT} characters); rename the app or the flag, then rerun.`,
    );
  }
  return name;
}

export function verdictConfigMap(
  input: VerdictConfigMapInput,
): ConfigMapManifest | undefined {
  if (input.verdict === "confirmed") {
    return undefined;
  }
  return {
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: {
      name: verdictConfigMapName(
        input.verdict,
        input.app,
        input.flag,
        input.window,
        input.start,
      ),
      namespace: VERDICT_CONFIGMAP_NAMESPACE,
    },
    data: { record: input.record },
  };
}

export function renderVerdictConfigMap(
  input: VerdictConfigMapInput,
): string | undefined {
  const manifest = verdictConfigMap(input);
  return manifest === undefined
    ? undefined
    : `${JSON.stringify(manifest, null, 2)}\n`;
}
