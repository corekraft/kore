import type { Kind } from "./schema-kinds.js";

const ROLLOUT_KINDS: readonly Kind[] = ["platform.rolled-out"];

export const COMMAND_OWNED_KINDS: readonly Kind[] = ["platform.rolled-out"];

const TAG = /^v\d+\.\d+\.\d+$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const CHART = /^[\w.+-]+@[\w.+-]+=sha256:[0-9a-f]{64}$/;

const isDigest = (v: unknown) => typeof v === "string" && DIGEST.test(v);

export interface RolloutChart {
  name: string;
  version: string;
  digest: string;
}

export function formatCharts(charts: readonly RolloutChart[]): string {
  return charts
    .map((chart) => `${chart.name}@${chart.version}=${chart.digest}`)
    .join(",");
}

export function parseCharts(text: string): RolloutChart[] {
  return text.split(",").map((entry) => {
    const [identity = "", digest = ""] = entry.split("=");
    const at = identity.indexOf("@");
    return {
      name: identity.slice(0, at),
      version: identity.slice(at + 1),
      digest,
    };
  });
}

export interface RolloutOrigin {
  environment: string;
  tag: string;
  chartLock: string;
  imageLock: string;
  charts: string;
}

export const ROLLOUT_RULES = [
  {
    field: "environment",
    check: (v: unknown) => typeof v === "string" && /^[\w.-]{1,64}$/.test(v),
    hint: "must be an environment name of letters, digits or . _ -",
    kinds: ROLLOUT_KINDS,
  },
  {
    field: "tag",
    check: (v: unknown) => typeof v === "string" && TAG.test(v),
    hint: "must be a release tag such as v1.4.0",
    kinds: ROLLOUT_KINDS,
  },
  {
    field: "chartLock",
    check: isDigest,
    hint: "must be sha256:<64 hex digits>",
    kinds: ROLLOUT_KINDS,
  },
  {
    field: "imageLock",
    check: isDigest,
    hint: "must be sha256:<64 hex digits>",
    kinds: ROLLOUT_KINDS,
  },
  {
    field: "charts",
    check: (v: unknown) =>
      typeof v === "string" &&
      v.length <= 16_384 &&
      v.split(",").every((entry) => CHART.test(entry)),
    hint: "must be name@version=sha256:<digest> entries joined by commas",
    kinds: ROLLOUT_KINDS,
  },
] as const;
