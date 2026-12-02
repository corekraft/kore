import {
  readDomainDocuments,
  type Capability,
  type CapabilityStatus,
  type Finding,
  type TreeDeps,
} from "../kb/index.js";

export interface CapabilityItem {
  item: number;
  capability: string;
  product: string;
  status: CapabilityStatus;
  domain: string;
  file: string;
}

export interface CapabilityItems {
  capabilities: Capability[];
  items: CapabilityItem[];
  problems: Finding[];
}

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
