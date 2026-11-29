// The field readers of one capability's flow map: each returns its value, or null after reporting the rule the field breaks. readCapability assembles them into the record.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { CapabilityFlag } from "./domain-capabilities.js";
import type { Flow } from "./flow-value.js";

export type Report = (message: string, fix: string) => void;

/** The capability ladder, least to most proven (ADR 0193, plan 18 Step 4). */
export const CAPABILITY_STATUSES = [
  "decided",
  "contract",
  "built",
  "proven",
  "live",
] as const;

export type CapabilityStatus = (typeof CAPABILITY_STATUSES)[number];

const NONE = "none";
const FLAG_NAME = /^[a-z][a-z0-9.-]*$/;
const ENVIRONMENT_NAME = /^[a-z][a-z0-9-]*$/;
const ISSUE_NUMBER = /^[1-9]\d*$/;
export const FIX_FIELD = "every capability carries each field the list names";
const FIX_ENVIRONMENTS = `write environments as a map from environment name to its activation evidence, e.g. environments: { local: "outcome 12" }, or {}`;
const FIX_DECIDED_BY =
  "list the ADR numbers that decide the capability, e.g. decided-by: [193]";

export const isText = (value: Flow | undefined): value is string =>
  typeof value === "string";
export const isList = (value: Flow | undefined): value is readonly Flow[] =>
  Array.isArray(value);
const isMap = (value: Flow | undefined): value is ReadonlyMap<string, Flow> =>
  value instanceof Map;

/** The capability's text field, or null after reporting that it is missing or not text. */
export function textOf(
  map: ReadonlyMap<string, Flow>,
  key: string,
  report: Report,
): string | null {
  const value = map.get(key);
  if (value === undefined) {
    report(
      `capabilities entry has no ${key}`,
      `add ${key}: to the capability; ${FIX_FIELD}`,
    );
    return null;
  }
  if (!isText(value) || value.trim() === "") {
    report(
      `capabilities ${key} is not a non-empty string`,
      `write ${key} as text`,
    );
    return null;
  }
  return value;
}

/** The capability's list field as its items, or null after reporting that it is not a list. */
export function listOf(
  map: ReadonlyMap<string, Flow>,
  key: string,
  report: Report,
): readonly Flow[] | null {
  const value = map.get(key);
  if (value === undefined) {
    report(
      `capabilities entry has no ${key}`,
      `add ${key}: [ ... ] to the capability; ${FIX_FIELD}`,
    );
    return null;
  }
  if (!isList(value)) {
    report(
      `capabilities ${key} is not a list`,
      `write ${key} as a flow list, e.g. ${key}: [ ... ]`,
    );
    return null;
  }
  return value;
}

/** The status, one rung of the capability ladder, or null after reporting it is missing or off the ladder. */
export function statusOf(
  map: ReadonlyMap<string, Flow>,
  report: Report,
): CapabilityStatus | null {
  const value = textOf(map, "status", report);
  if (value === null) {
    return null;
  }
  const status = CAPABILITY_STATUSES.find((name) => name === value);
  if (status === undefined) {
    report(
      `status ${value} is not on the capability ladder`,
      `use one of ${CAPABILITY_STATUSES.join(", ")}`,
    );
  }
  return status ?? null;
}

/** `flag` names a flag, or is `none` with a flag-reason; a flag-reason beside a named flag is a problem. */
export function flagOf(
  map: ReadonlyMap<string, Flow>,
  report: Report,
): CapabilityFlag | null {
  const name = textOf(map, "flag", report);
  if (name === null) {
    return null;
  }
  const reason = map.get("flag-reason");
  if (name !== NONE) {
    if (!FLAG_NAME.test(name)) {
      report(
        `flag ${name} is not a flag name`,
        "name the flag in lowercase, such as kb.health, or write flag: none with a flag-reason",
      );
      return null;
    }
    if (reason !== undefined) {
      report(
        "flag-reason explains flag none only",
        "remove flag-reason, or set flag: none",
      );
      return null;
    }
    return { kind: "flag", name };
  }
  if (reason === undefined) {
    report(
      "flag none has no flag-reason",
      "add flag-reason: with why no flag guards it; only no-behaviour-change or pre-flag capabilities may use none",
    );
    return null;
  }
  if (!isText(reason) || reason.trim() === "") {
    report(
      "flag-reason is not a non-empty string",
      "write flag-reason as text saying why no flag guards it",
    );
    return null;
  }
  return { kind: "none", reason };
}

/** A non-empty list of product slugs. */
export function productsOf(
  map: ReadonlyMap<string, Flow>,
  report: Report,
): string[] | null {
  const list = listOf(map, "products", report);
  if (list === null) {
    return null;
  }
  const names = list.filter(isText);
  if (
    names.length !== list.length ||
    names.length === 0 ||
    names.some((name) => name.trim() === "")
  ) {
    report(
      "products is not a non-empty list of product slugs",
      "list each product the capability serves, e.g. products: [kore-local]",
    );
    return null;
  }
  return names;
}

/** A list of issue numbers, possibly empty. */
export function itemsOf(
  map: ReadonlyMap<string, Flow>,
  report: Report,
): number[] | null {
  const list = listOf(map, "items", report);
  if (list === null) {
    return null;
  }
  const numbers: number[] = [];
  for (const item of list) {
    if (!isText(item) || !ISSUE_NUMBER.test(item)) {
      report(
        "items is not a list of issue numbers",
        "list the issue numbers the capability is built in, e.g. items: [2278]",
      );
      return null;
    }
    numbers.push(Number(item));
  }
  return numbers;
}

/** The ADR numbers that decide the capability, possibly none; each must name an ADR the tree holds. */
export function decidedByOf(
  map: ReadonlyMap<string, Flow>,
  report: Report,
  adrs: ReadonlyMap<number, string>,
): number[] | null {
  const value = map.get("decided-by");
  if (value === undefined) {
    return [];
  }
  if (!isList(value)) {
    report("decided-by is not a list of ADR numbers", FIX_DECIDED_BY);
    return null;
  }
  const numbers: number[] = [];
  for (const item of value) {
    if (!isText(item) || !ISSUE_NUMBER.test(item)) {
      report("decided-by is not a list of ADR numbers", FIX_DECIDED_BY);
      return null;
    }
    const number = Number(item);
    if (!adrs.has(number)) {
      report(
        `decided-by names ADR ${number}, which does not exist`,
        "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it",
      );
      return null;
    }
    numbers.push(number);
  }
  return numbers;
}

/** A map from environment name to non-empty evidence; an empty map is a capability with no activation yet. */
export function environmentsOf(
  map: ReadonlyMap<string, Flow>,
  report: Report,
): ReadonlyMap<string, string> | null {
  const value = map.get("environments");
  if (!isMap(value)) {
    report(
      value === undefined
        ? "capabilities entry has no environments"
        : "environments is not a map",
      FIX_ENVIRONMENTS,
    );
    return null;
  }
  const environments = new Map<string, string>();
  for (const [name, evidence] of value) {
    if (!ENVIRONMENT_NAME.test(name)) {
      report(
        `environments key ${name} is not an environment name`,
        "name the environment in lowercase, such as local or kore-vps",
      );
    } else if (!isText(evidence) || evidence.trim() === "") {
      report(
        `environments ${name} has no evidence`,
        `write the activation evidence for ${name} as a non-empty string`,
      );
    } else {
      environments.set(name, evidence);
    }
  }
  return environments.size === value.size ? environments : null;
}
