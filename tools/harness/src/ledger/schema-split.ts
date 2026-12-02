import type { Kind } from "./schema-kinds.js";

const SPLIT_KINDS: readonly Kind[] = ["token.split"];

const NAME = /^[\w.:/#@-]{1,128}$/;
const isName = (v: unknown) => typeof v === "string" && NAME.test(v);
const isCount = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;

export interface SplitOrigin {
  model: string;
  firstPrompt: number;
  largestPrompt: number;
  overCap?: number;
  lowRequests: number;
  lowInput: number;
  lowCacheWrite5m: number;
  lowCacheWrite1h: number;
  lowCacheRead: number;
  lowOutput: number;
  highRequests: number;
  highInput: number;
  highCacheWrite5m: number;
  highCacheWrite1h: number;
  highCacheRead: number;
  highOutput: number;
}

const COUNT_FIELDS: readonly (keyof Omit<SplitOrigin, "model" | "overCap">)[] =
  [
    "firstPrompt",
    "largestPrompt",
    "lowRequests",
    "lowInput",
    "lowCacheWrite5m",
    "lowCacheWrite1h",
    "lowCacheRead",
    "lowOutput",
    "highRequests",
    "highInput",
    "highCacheWrite5m",
    "highCacheWrite1h",
    "highCacheRead",
    "highOutput",
  ];

export const SPLIT_RULES = [
  {
    field: "model",
    check: isName,
    hint: "must be a model name of letters, digits or . _ : / # @ -",
    kinds: SPLIT_KINDS,
  },
  ...COUNT_FIELDS.map((field) => ({
    field,
    check: isCount,
    hint: "must be a whole number, 0 or more",
    kinds: SPLIT_KINDS,
  })),
  {
    field: "overCap",
    check: isCount,
    hint: "must be a whole number, 0 or more",
    kinds: SPLIT_KINDS,
    optional: true,
  },
] as const;

const COMPACTION_KINDS: readonly Kind[] = ["session.compacted"];

export interface CompactionOrigin {
  compaction: number;
}

export const COMPACTION_RULES = [
  {
    field: "compaction",
    check: (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 1,
    hint: "must be a positive integer",
    kinds: COMPACTION_KINDS,
  },
] as const;
