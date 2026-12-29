import { isDeepStrictEqual } from "node:util";

type Obj = Record<string, unknown>;

export interface EntryPair {
  path: string;
  before: Obj | undefined;
  after: Obj | undefined;
}

export interface EntryFlip {
  flag: string;
  environment: string;
}

export interface ActivationEntry {
  flag: string;
  environment: string;
  activatedAt: string;
  proof: string;
}

export interface EntryResult {
  refusals: string[];
  entries: ActivationEntry[];
}

const LIST = "activations";
const FIELDS = ["flag", "environment", "activatedAt", "proof"] as const;

function listOf(value: Obj): unknown[] | undefined {
  const list = value[LIST];
  return Array.isArray(list) ? list : undefined;
}

function withoutList(value: Obj): Obj {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== LIST),
  );
}

function missingField(entry: unknown): string | undefined {
  const fields = (
    typeof entry === "object" && entry !== null ? entry : {}
  ) as Record<string, unknown>;
  return FIELDS.find(
    (field) => typeof fields[field] !== "string" || fields[field] === "",
  );
}

function sameTurnOn(entry: ActivationEntry, flip: EntryFlip): boolean {
  return entry.flag === flip.flag && entry.environment === flip.environment;
}

function turnOnsOf(flips: readonly EntryFlip[]): string {
  const named = flips.map((f) => `${f.flag} in ${f.environment}`).join(" and ");
  return flips.length === 1
    ? `the turn-on is ${named}`
    : `the turn-ons are ${named}`;
}

function entryRefusal(
  path: string,
  entry: unknown,
  flips: readonly EntryFlip[],
  matched: readonly ActivationEntry[],
): string | undefined {
  const field = missingField(entry);
  if (field !== undefined) {
    return `${path} adds an entry with no ${field}, so it cannot record an activation. Add a ${field} to it, then rerun`;
  }
  const added = entry as ActivationEntry;
  const flip = flips.find((f) => sameTurnOn(added, f));
  if (flip === undefined) {
    const turned =
      flips.length === 0
        ? "the PR turns on no flag outside local"
        : turnOnsOf(flips);
    return `${path} adds an entry for ${added.flag} in ${added.environment}, but ${turned}. Each entry names a turn-on of this PR`;
  }
  if (matched.some((m) => sameTurnOn(m, flip))) {
    return `${path} adds two entries for ${flip.flag} in ${flip.environment}. Keep one`;
  }
  return undefined;
}

export function entryRule(
  pair: EntryPair | undefined,
  flips: readonly EntryFlip[],
): EntryResult {
  if (pair === undefined) {
    return { refusals: [], entries: [] };
  }
  const { path, before, after } = pair;
  if (before === undefined) {
    return {
      refusals: [
        `${path} cannot be read at the base, so its entries cannot be compared`,
      ],
      entries: [],
    };
  }
  if (after === undefined) {
    return {
      refusals: [
        `${path} cannot be read at the head, so its entries cannot be compared`,
      ],
      entries: [],
    };
  }
  if (!isDeepStrictEqual(withoutList(before), withoutList(after))) {
    return {
      refusals: [
        `${path} changes more than its ${LIST} list; an activation adds entries and changes nothing else`,
      ],
      entries: [],
    };
  }
  const beforeList = listOf(before);
  const afterList = listOf(after);
  if (beforeList === undefined || afterList === undefined) {
    return {
      refusals: [`${path} has no ${LIST} list to compare`],
      entries: [],
    };
  }
  if (
    afterList.length < beforeList.length ||
    !isDeepStrictEqual(afterList.slice(0, beforeList.length), beforeList)
  ) {
    return {
      refusals: [
        `${path} changes an existing entry. An activation only adds entries at the end of ${LIST}`,
      ],
      entries: [],
    };
  }
  const entries: ActivationEntry[] = [];
  const refusals: string[] = [];
  for (const entry of afterList.slice(beforeList.length)) {
    const refusal = entryRefusal(path, entry, flips, entries);
    if (refusal !== undefined) {
      refusals.push(refusal);
    } else {
      entries.push(entry as ActivationEntry);
    }
  }
  return refusals.length === 0
    ? { refusals, entries }
    : { refusals, entries: [] };
}
