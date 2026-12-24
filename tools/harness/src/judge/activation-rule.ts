import { isDeepStrictEqual } from "node:util";
import { ACTIVATION_RECORDS } from "../flag/index.js";
import {
  entryRule,
  type ActivationEntry,
  type EntryPair,
} from "./activation-entry.js";
import type { ChangedFile } from "./diff.js";

type Obj = Record<string, unknown>;

export interface OverlayPair {
  environment: string;
  path: string;
  before: Obj | undefined;
  after: Obj | undefined;
}

export interface Flip {
  flag: string;
  environment: string;
  production: boolean;
}

export interface RuleResult {
  flips: Flip[];
  refusals: string[];
  entries?: ActivationEntry[];
}

const OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;
const IDEA = /^docs\/ideas\/[^/]+\.md$/;
const SPEC = /\.spec\.ts$/;
const RECORDS = ACTIVATION_RECORDS;
const NO_FLIP =
  "The PR turns no flag on outside local, so it is no activation to check";

function kindOf(file: ChangedFile): string {
  if (file.deleted) {
    return "deleted";
  }
  return file.status === "added" ? "added" : "changed";
}

function fileRefusals(files: readonly ChangedFile[]): string[] {
  return files
    .filter(
      (f) =>
        !(
          OVERLAY.test(f.path) ||
          IDEA.test(f.path) ||
          SPEC.test(f.path) ||
          f.path === RECORDS
        ) || f.deleted,
    )
    .map(
      (f) =>
        `${f.path} is ${kindOf(f)}, and an activation may change only an environment overlay, an idea record, a spec or its activation entry`,
    );
}

function without(value: Obj, key: string): Obj {
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));
}

function featuresOf(value: Obj): Record<string, unknown> | undefined {
  const features = value["features"];
  return typeof features === "object" &&
    features !== null &&
    !Array.isArray(features)
    ? (features as Record<string, unknown>)
    : undefined;
}

function differingKeys(before: Obj, after: Obj): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((key) => !isDeepStrictEqual(before[key], after[key]));
}

function flagChange(
  pair: OverlayPair,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  flag: string,
): { flip?: Flip; refusal?: string } {
  if (!(flag in before)) {
    return {
      refusal: `${pair.path} adds flag ${flag}, which the base does not declare`,
    };
  }
  if (!(flag in after)) {
    return { refusal: `${pair.path} removes flag ${flag}` };
  }
  if (isDeepStrictEqual(before[flag], after[flag])) {
    return {};
  }
  if (before[flag] === false && after[flag] === true) {
    if (pair.environment === "local") {
      return {
        refusal: `${pair.path} turns ${flag} on in local; an activation turns a flag on outside local`,
      };
    }
    return {
      flip: {
        flag,
        environment: pair.environment,
        production: pair.after?.["production"] === true,
      },
    };
  }
  return {
    refusal: `${pair.path} changes ${flag} from ${String(before[flag])} to ${String(after[flag])}; an activation only turns a false flag true`,
  };
}

function pairCheck(pair: OverlayPair): RuleResult {
  if (pair.before === undefined) {
    return {
      flips: [],
      refusals: [
        `${pair.path} cannot be read at the base, so its values cannot be compared`,
      ],
    };
  }
  if (pair.after === undefined) {
    return {
      flips: [],
      refusals: [
        `${pair.path} cannot be read at the head, so its values cannot be compared`,
      ],
    };
  }
  const before = featuresOf(pair.before);
  const after = featuresOf(pair.after);
  if (before === undefined || after === undefined) {
    return {
      flips: [],
      refusals: [`${pair.path} has no features map to compare`],
    };
  }
  const others = differingKeys(
    without(pair.before, "features"),
    without(pair.after, "features"),
  );
  const refusals = others.map(
    (key) =>
      `${pair.path} changes the overlay value ${key}; an activation changes no value but a flag`,
  );
  const flags = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const flips: Flip[] = [];
  for (const flag of flags) {
    const change = flagChange(pair, before, after, flag);
    if (change.flip !== undefined) {
      flips.push(change.flip);
    }
    if (change.refusal !== undefined) {
      refusals.push(change.refusal);
    }
  }
  return { flips, refusals };
}

function recordsRefusals(
  files: readonly ChangedFile[],
  records: EntryPair | undefined,
  flips: readonly Flip[],
): { refusals: string[]; entries: ActivationEntry[] } {
  if (!files.some((f) => f.path === RECORDS && !f.deleted)) {
    return { refusals: [], entries: [] };
  }
  if (records === undefined) {
    return {
      refusals: [
        `${RECORDS} cannot be read, so its entries cannot be compared`,
      ],
      entries: [],
    };
  }
  const checked = entryRule(records, flips);
  return { refusals: checked.refusals, entries: checked.entries };
}

function oneTurnOnRefusal(production: Flip[], flips: Flip[]): string {
  const named = (list: Flip[]) =>
    list.map((f) => `${f.flag} in ${f.environment}`).join(", ");
  return `${named(production)} is a production overlay, and a production activation holds one turn-on; this PR turns on ${flips.length}: ${named(flips)}. Split the other turn-ons into their own pull request`;
}

export function activationRule(
  files: readonly ChangedFile[],
  overlays: readonly OverlayPair[],
  records?: EntryPair,
): RuleResult {
  const refusals = fileRefusals(files);
  const flips: Flip[] = [];
  for (const pair of overlays) {
    const checked = pairCheck(pair);
    flips.push(...checked.flips);
    refusals.push(...checked.refusals);
  }
  if (flips.length === 0) {
    refusals.push(NO_FLIP);
  }
  const production = flips.filter((f) => f.production);
  if (production.length > 0 && flips.length > 1) {
    refusals.push(oneTurnOnRefusal(production, flips));
  }
  const entries = recordsRefusals(files, records, flips);
  refusals.push(...entries.refusals);
  return refusals.length === 0
    ? { flips, refusals, entries: entries.entries }
    : { flips: [], refusals };
}
