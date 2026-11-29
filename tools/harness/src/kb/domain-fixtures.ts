// Document builders shared by the domain document specs: a fake tree and charter or capability-list text with fixed front matter. A support file is not a unit, so it needs no spec of its own (ADR 0098).
import type { TreeDeps } from "./index.js";

export const CHARTER = "docs/domains/knowledge/CHARTER.md";
export const CAPABILITIES = "docs/domains/knowledge/CAPABILITIES.md";

export function tree(docs: Record<string, string>): TreeDeps {
  return {
    files: () => Object.keys(docs),
    read: (path) => docs[path] ?? null,
  };
}

/** A charter whose front matter is the given lines, with the usual document fields. */
export function charter(owns: string): string {
  return `---
status: accepted
summary: The knowledge health check.
last-verified: 2026-11-29
${owns}
---

# Knowledge
`;
}

/** A capability list whose front matter is the given lines, with the usual document fields. */
export function capabilities(list: string): string {
  return `---
status: accepted
summary: What the knowledge base offers.
last-verified: 2026-11-29
${list}
---

# Knowledge capabilities
`;
}

/** One built capability with a flag, a product, an issue and a local environment; every field is in the Prettier form (trailing commas). */
export const ONE_CAPABILITY = `capabilities: [
  {
    id: kb-check,
    title: Knowledge health check,
    status: built,
    flag: kb.health,
    products: [kore-local,],
    items: [2278,],
    environments: { local: "outcome 12", },
  },
]`;
