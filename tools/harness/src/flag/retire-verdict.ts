import type { ManifestEntry } from "./manifest.js";
import { FLAG_MANIFEST } from "./requirements.js";

const DAY_MS = 86_400_000;

export interface RetireEnvironment {
  name: string;
  hasOverlay: boolean;
  on: boolean;
  proven: boolean;
  activated: string | undefined;
}

export interface RetireFacts {
  flag: string;
  entry: ManifestEntry | undefined;
  environments: RetireEnvironment[];
  reverts: string[];
  soakDays: number;
  now: Date;
  localRule: boolean;
  requiredBy: string[];
}

export function retirementEnvironments(entry: ManifestEntry): string[] {
  return entry.applies.filter((name) => !entry.notApplicable.includes(name));
}

export function isLocalRetirement(entry: ManifestEntry): boolean {
  return (
    entry.kind !== "environment" &&
    retirementEnvironments(entry).includes("local")
  );
}

export function keepsLocalEntry(facts: RetireFacts): boolean {
  return (
    facts.localRule &&
    facts.entry !== undefined &&
    facts.entry.kind === "harness" &&
    isLocalRetirement(facts.entry)
  );
}

export function retireRefusals(facts: RetireFacts): string[] {
  const { entry, flag } = facts;
  if (entry === undefined) {
    return [
      `${flag} is not declared in ${FLAG_MANIFEST}, so it has no entry to retire`,
    ];
  }
  if (entry.retired === true) {
    return [
      `${flag} is already retired; its entries stay until a later change can show that no older harness bundle reads them`,
    ];
  }
  if (facts.localRule && isLocalRetirement(entry)) {
    return localRefusals(facts);
  }
  if (entry.kind !== "feature") {
    return [
      `${flag} is a ${entry.kind} flag; only a feature flag retires (ADR 0149)`,
    ];
  }
  const names = retirementEnvironments(entry);
  if (names.length === 0) {
    return [
      `${flag} applies to no environment, so nothing shows it has soaked`,
    ];
  }
  const reasons: string[] = [];
  const activations: number[] = [];
  for (const name of names) {
    const env = facts.environments.find((e) => e.name === name);
    reasons.push(...environmentRefusals(flag, name, env));
    if (env?.activated !== undefined) {
      activations.push(Date.parse(env.activated));
    }
  }
  if (activations.length === names.length) {
    reasons.push(...soakRefusals(facts, Math.max(...activations)));
  }
  return reasons;
}

function localRefusals(facts: RetireFacts): string[] {
  const local = facts.environments.find((e) => e.name === "local");
  const reasons = environmentRefusals(facts.flag, "local", local);
  for (const other of facts.requiredBy) {
    reasons.push(
      `${other} requires ${facts.flag}, so ${facts.flag} cannot retire until ${other} no longer names it in its requires`,
    );
  }
  return reasons;
}

function environmentRefusals(
  flag: string,
  name: string,
  env: RetireEnvironment | undefined,
): string[] {
  if (env === undefined || !env.hasOverlay) {
    return [`${name} has no environment overlay to read ${flag} from`];
  }
  const reasons: string[] = [];
  if (!env.on) {
    reasons.push(`${flag} is off in ${name}`);
  }
  if (!env.proven) {
    reasons.push(`${flag} has no recorded outcome in ${name}`);
  }
  if (env.activated === undefined) {
    reasons.push(`${flag} has no recorded activation in ${name}`);
  }
  return reasons;
}

function soakRefusals(facts: RetireFacts, latest: number): string[] {
  const since = new Date(latest).toISOString();
  const ends = latest + facts.soakDays * DAY_MS;
  const reasons: string[] = [];
  if (facts.now.getTime() < ends) {
    reasons.push(
      `the soak after ${since} ends ${new Date(ends).toISOString()} and has not elapsed`,
    );
  }
  for (const reverted of facts.reverts) {
    if (Date.parse(reverted) >= latest) {
      reasons.push(
        `a revert was recorded at ${reverted}, inside the soak after ${since}`,
      );
    }
  }
  return reasons;
}
