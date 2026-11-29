// One capability in a domain's CAPABILITIES.md: its flow map read into a typed record, with a problem for each field that is missing or malformed.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import {
  CAPABILITY_STATUSES,
  type CapabilityStatus,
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

export { CAPABILITY_STATUSES, type CapabilityStatus };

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

/** The name a capability's findings carry: its id, or a stand-in when the id is missing or blank, since such a capability has no name. */
function nameOf(map: ReadonlyMap<string, Flow>): string {
  const id = map.get("id");
  return typeof id === "string" && id.trim() !== "" ? id : "(no id)";
}

/** One capability's record, or null after reporting each problem it has; `line` is the line of the capabilities key. Each problem names the capability, so a finding says which one is wrong. */
export function readCapability(
  file: string,
  domain: string,
  line: number,
  map: ReadonlyMap<string, Flow>,
): { capability: Capability | null; problems: Finding[] } {
  const problems: Finding[] = [];
  const name = nameOf(map);
  const report: Report = (message, fix) => {
    problems.push(finding(file, line, `capability ${name}: ${message}`, fix));
  };
  for (const key of map.keys()) {
    if (!FIELDS.includes(key)) {
      report(
        `key ${key} is not a capability field`,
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
  const decidedBy = decidedByOf(map, report);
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
