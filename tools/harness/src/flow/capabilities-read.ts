// Each domain's CAPABILITIES.md item lists, read through the kb domain's public surface: one row per listed item and product, with the capability's hand-written status for the mismatch check. The kb reader does the parsing and reports each malformed entry with its file and line; this reader only flattens what it returns.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md; infra/plans/18-product-lanes.md (Step 1b, the capability ladder)

import {
  readDomainDocuments,
  type Capability,
  type CapabilityStatus,
  type Finding,
  type TreeDeps,
} from "../kb/index.js";

/** One listed item for one product its capability serves: the GitHub number the capability is built in, and the capability's status as written. */
export interface CapabilityItem {
  item: number;
  capability: string;
  product: string;
  status: CapabilityStatus;
  domain: string;
  file: string;
}

/** Every capability with its status, every item row, and each problem the kb reader found reading the documents. */
export interface CapabilityItems {
  capabilities: Capability[];
  items: CapabilityItem[];
  problems: Finding[];
}

/** Reads the capability records through the kb reader and returns one row per listed item and product, in the reader's order. */
export function readCapabilityItems(deps: TreeDeps): CapabilityItems {
  const documents = readDomainDocuments(deps);
  const items = documents.capabilities.flatMap((capability) =>
    capability.products.flatMap((product) =>
      capability.items.map((item): CapabilityItem => ({
        item,
        capability: capability.id,
        product,
        status: capability.status,
        domain: capability.domain,
        file: capability.file,
      })),
    ),
  );
  return {
    capabilities: documents.capabilities,
    items,
    problems: documents.problems,
  };
}
