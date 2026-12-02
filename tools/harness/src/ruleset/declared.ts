import type { Mode } from "../guardrail/index.js";

export const DECLARED_DIR = ".github/rulesets";

export class RulesetError extends Error {}

export type Json = Record<string, unknown>;

export const candidateName = (target: string): string => `${target}-candidate`;

export const ruleName = (target: string, type: string): string =>
  `${target}-ruleset-${type.replaceAll("_", "-")}`;

export function parseDeclared(path: string, text: string): Json {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      const body = value as Json;
      if (typeof body["name"] === "string" && Array.isArray(body["rules"])) {
        return body;
      }
    }
  } catch {}
  throw new RulesetError(
    `${path} must be a JSON object with a "name" and a "rules" list. Fix the file, then rerun.`,
  );
}

const rulesOf = (body: Json): Json[] => (body["rules"] as Json[]) ?? [];
const typeOf = (rule: Json): string => String(rule["type"]);
export const typesOf = (rules: readonly Json[]): string[] => rules.map(typeOf);

export interface Staged {
  main: Json[];
  candidate: Json[];
  pending: string[];
}

export function stage(
  declared: Json,
  modeOf: (type: string) => Mode,
  main: Json | undefined,
  candidate: Json | undefined,
): Staged {
  const liveMain = new Map(rulesOf(main ?? {}).map((r) => [typeOf(r), r]));
  const liveCandidate = new Map(
    rulesOf(candidate ?? {}).map((r) => [typeOf(r), r]),
  );
  const staged: Staged = { main: [], candidate: [], pending: [] };
  for (const rule of rulesOf(declared)) {
    const type = typeOf(rule);
    const params = rule["parameters"] ?? {};
    const there = liveMain.get(type);
    const held = liveCandidate.get(type);
    const observed = held !== undefined && covers(params, held["parameters"]);
    if (modeOf(type) === "enforce" && main === undefined) {
      staged.main.push(rule);
    } else if (
      modeOf(type) === "enforce" &&
      there &&
      covers(params, there["parameters"])
    ) {
      staged.main.push(there);
    } else if (modeOf(type) === "enforce" && observed) {
      staged.main.push(rule);
    } else {
      staged.candidate.push(rule);
      if (modeOf(type) === "enforce") {
        staged.pending.push(type);
      }
      if (there !== undefined) {
        staged.main.push(there);
      }
    }
  }
  return staged;
}

function covers(want: unknown, have: unknown): boolean {
  if (Array.isArray(want)) {
    return (
      Array.isArray(have) &&
      want.length === have.length &&
      want.every((w, i) => covers(w, have[i]))
    );
  }
  if (typeof want === "object" && want !== null) {
    const live =
      typeof have === "object" && have !== null ? (have as Json) : {};
    return Object.entries(want).every(([k, w]) => covers(w, live[k]));
  }
  return want === have;
}

function changedRules(want: readonly Json[], have: readonly Json[]): string[] {
  const live = new Map(have.map((r) => [typeOf(r), r]));
  return want
    .filter((w) => {
      const there = live.get(typeOf(w));
      return (
        there !== undefined &&
        !covers(w["parameters"] ?? {}, there["parameters"])
      );
    })
    .map(typeOf);
}

const idOf = (live: Json, name: string): number => {
  if (typeof live["id"] !== "number") {
    throw new RulesetError(
      `GitHub returned the live ruleset ${name} without a numeric id, so it cannot be updated. Check it in the repository settings, then rerun.`,
    );
  }
  return live["id"];
};

const enforcementOf = (live: Json): string =>
  typeof live["enforcement"] === "string" ? live["enforcement"] : "unknown";

export interface MainPlan {
  action: "create" | "update" | "none";
  id?: number;
  from?: string;
  enforcement: "active";
  added: string[];
  removed: string[];
  weakened: string[];
  pending: string[];
  changed: string[];
  body: Json;
}

export function planMain(
  declared: Json,
  staged: Staged,
  live: Json | undefined,
): MainPlan {
  const body = { ...declared, rules: staged.main, enforcement: "active" };
  const want = typesOf(staged.main);
  const none = { weakened: [], pending: staged.pending };
  if (live === undefined) {
    return {
      action: "create",
      enforcement: "active",
      added: want,
      removed: [],
      changed: [],
      body,
      ...none,
    };
  }
  const have = typesOf(rulesOf(live));
  const fields = Object.entries(declared)
    .filter(([key, value]) => key !== "rules" && !covers(value, live[key]))
    .map(([key]) => key);
  const changed = [...fields, ...changedRules(staged.main, rulesOf(live))];
  const added = want.filter((t) => !have.includes(t));
  const removed = have.filter((t) => !typesOf(rulesOf(declared)).includes(t));
  const from = enforcementOf(live);
  const unchanged =
    changed.length + added.length + removed.length === 0 && from === "active";
  return {
    action: unchanged ? "none" : "update",
    id: idOf(live, String(declared["name"])),
    from,
    enforcement: "active",
    added,
    removed,
    changed,
    body,
    ...none,
  };
}

export interface CandidatePlan {
  name: string;
  action: "create" | "update" | "none";
  id?: number;
  enforcement: "evaluate";
  rules: string[];
  body: Json;
}

export function planCandidate(
  declared: Json,
  audited: Json[],
  live: Json | undefined,
): CandidatePlan {
  const name = candidateName(String(declared["name"]));
  const body = { ...declared, name, rules: audited, enforcement: "evaluate" };
  const base = {
    name,
    enforcement: "evaluate" as const,
    rules: typesOf(audited),
    body,
  };
  if (live === undefined) {
    return { ...base, action: audited.length === 0 ? "none" : "create" };
  }
  const sameRules =
    typesOf(rulesOf(live)).join() === typesOf(audited).join() &&
    changedRules(audited, rulesOf(live)).length === 0;
  const sameFields = Object.entries(declared)
    .filter(([key]) => !["rules", "name"].includes(key))
    .every(([key, value]) => covers(value, live[key]));
  const unchanged =
    sameRules && sameFields && enforcementOf(live) === "evaluate";
  return {
    ...base,
    action: unchanged ? "none" : "update",
    id: idOf(live, name),
  };
}
