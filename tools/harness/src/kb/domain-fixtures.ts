// Fixtures shared by the domain document unit specs: the two document paths, a fake tree, and a built capability record. A support file is not a unit, so it needs no spec of its own (ADR 0098).
import type { Capability } from "./domain-capabilities.js";
import type { TreeDeps } from "./index.js";

export const CHARTER = "docs/domains/knowledge/CHARTER.md";
export const CAPABILITIES = "docs/domains/knowledge/CAPABILITIES.md";
export const CONTEXT_MAP = "docs/domains/context-map.md";

export function tree(docs: Record<string, string>): TreeDeps {
  return {
    files: () => Object.keys(docs),
    read: (path) => docs[path] ?? null,
  };
}

/** A built capability record for a file and domain, as readCapability returns it. */
export function capabilityRecord(
  file: string,
  domain: string,
  id = "kb-check",
): Capability {
  return {
    file,
    domain,
    id,
    title: "Knowledge health check",
    status: "built",
    flag: { kind: "flag", name: "kb.health" },
    products: ["kore-local"],
    items: [2278],
    decidedBy: [],
    line: 6,
    environments: new Map([["local", "outcome 12"]]),
  };
}
