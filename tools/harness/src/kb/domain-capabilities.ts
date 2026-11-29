// One capability in a domain's CAPABILITIES.md: its flow map read into a typed record, with a problem for each field that is missing or malformed.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { Flow } from "./flow-value.js";
import { finding, type Finding } from "./markdown.js";

/** The capability ladder, least to most proven (ADR 0193, plan 18 Step 4). */
export const CAPABILITY_STATUSES = [
  "decided",
  "contract",
  "built",
  "proven",
  "live",
] as const;

export type CapabilityStatus = (typeof CAPABILITY_STATUSES)[number];

/** The flag that guards a capability, or the reason it has none. */
export type CapabilityFlag =
  { kind: "flag"; name: string } | { kind: "none"; reason: string };

export interface Capability {
  file: string;
  domain: string;
  id: string;
  title: string;
  status: CapabilityStatus;
  flag: CapabilityFlag;
  products: string[];
  items: number[];
  environments: ReadonlyMap<string, string>;
}

/** Every key a capability may carry; any other key is a problem. */
const FIELDS = [
  "id",
  "title",
  "status",
  "flag",
  "flag-reason",
  "products",
  "items",
  "environments",
];
const NONE = "none";
const FLAG_NAME = /^[a-z][a-z0-9.-]*$/;
const ENVIRONMENT_NAME = /^[a-z][a-z0-9-]*$/;
const ISSUE_NUMBER = /^[1-9]\d*$/;
const FIX_FIELD = "every capability carries each field the list names";
const FIX_ENVIRONMENTS = `write environments as a map from environment name to its activation evidence, e.g. environments: { local: "outcome 12" }, or {}`;

type Report = (message: string, fix: string) => void;

const isText = (value: Flow | undefined): value is string =>
  typeof value === "string";
const isList = (value: Flow | undefined): value is readonly Flow[] =>
  Array.isArray(value);
const isMap = (value: Flow | undefined): value is ReadonlyMap<string, Flow> =>
  value instanceof Map;

/** The capability's text field, or null after reporting that it is missing or not text. */
function textOf(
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
function listOf(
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

function statusOf(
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
function flagOf(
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
function productsOf(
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
function itemsOf(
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

/** A map from environment name to non-empty evidence; an empty map is a capability with no activation yet. */
function environmentsOf(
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

/** One capability's record, or null after reporting each problem it has; `line` is the line of the capabilities key. */
export function readCapability(
  file: string,
  domain: string,
  line: number,
  map: ReadonlyMap<string, Flow>,
): { capability: Capability | null; problems: Finding[] } {
  const problems: Finding[] = [];
  const report: Report = (message, fix) => {
    problems.push(finding(file, line, message, fix));
  };
  for (const key of map.keys()) {
    if (!FIELDS.includes(key)) {
      report(
        `capabilities entry has an unknown key ${key}`,
        `remove ${key}; a capability takes ${FIELDS.join(", ")}`,
      );
    }
  }
  const id = textOf(map, "id", report);
  const title = textOf(map, "title", report);
  const status = statusOf(map, report);
  const flag = flagOf(map, report);
  const products = productsOf(map, report);
  const items = itemsOf(map, report);
  const environments = environmentsOf(map, report);
  if (
    id === null ||
    title === null ||
    status === null ||
    flag === null ||
    products === null ||
    items === null ||
    environments === null ||
    problems.length > 0
  ) {
    return { capability: null, problems };
  }
  return {
    capability: {
      file,
      domain,
      id,
      title,
      status,
      flag,
      products,
      items,
      environments,
    },
    problems,
  };
}
