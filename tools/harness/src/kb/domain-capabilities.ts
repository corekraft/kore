// One capability in a domain's CAPABILITIES.md: its flow map read into a typed record, with a problem for each field that is missing or malformed.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { CAPABILITY_RUNGS, type CapabilityRung } from "../flow/index.js";
import {
  decidedByOf,
  environmentsOf,
  flagOf,
  itemsOf,
  productsOf,
  statusOf,
  textOf,
  type Report,
} from "./domain-capability-fields.js";
import type { Flow } from "./flow-value.js";
import { finding, type Finding } from "./markdown.js";

/** The capability ladder, least to most proven (ADR 0193, plan 18 Step 4). */
export const CAPABILITY_STATUSES = CAPABILITY_RUNGS;

export type CapabilityStatus = CapabilityRung;

/** The flag that guards a capability, or the reason it has none. */
export type CapabilityFlag =
  { kind: "flag"; name: string } | { kind: "none"; reason: string };

export interface Capability {
  file: string;
  domain: string;
  /** The line of the capabilities key the record was read from, for findings about it. */
  line: number;
  id: string;
  title: string;
  status: CapabilityStatus;
  flag: CapabilityFlag;
  products: string[];
  items: number[];
  /** The ADR numbers that decide the capability; a decided ADR is accepted (ADR 0193). */
  decidedBy: number[];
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
  "decided-by",
  "environments",
];

/** One capability's record, or null after reporting each problem it has; `line` is the line of the capabilities key. `adrs` maps each ADR the tree holds to its status. */
export function readCapability(
  file: string,
  domain: string,
  line: number,
  map: ReadonlyMap<string, Flow>,
  adrs: ReadonlyMap<number, string>,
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
  const decidedBy = decidedByOf(map, report, adrs);
  const environments = environmentsOf(map, report);
  if (
    id === null ||
    title === null ||
    status === null ||
    flag === null ||
    products === null ||
    items === null ||
    decidedBy === null ||
    environments === null ||
    problems.length > 0
  ) {
    return { capability: null, problems };
  }
  return {
    capability: {
      file,
      domain,
      line,
      id,
      title,
      status,
      flag,
      products,
      items,
      decidedBy,
      environments,
    },
    problems,
  };
}
