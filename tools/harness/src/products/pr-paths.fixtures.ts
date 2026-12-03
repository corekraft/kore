import type { LinkedIssue, Owner, PrPathsInput } from "./pr-paths.js";
import type { ProductRow } from "./table.js";

export function fakeGlob(path: string, glob: string): boolean {
  if (glob.endsWith("/**")) {
    return path.startsWith(glob.slice(0, -2));
  }
  return path === glob;
}

export const ROWS: ProductRow[] = [
  { slug: "factory", kind: "domain", name: "Factory", items: [] },
  { slug: "images", kind: "domain", name: "Images", items: [1565] },
  { slug: "ship-an-app", kind: "cross-domain", name: "Ship an app", items: [] },
  { slug: "none", kind: "none", name: "No product yet", items: [1566] },
];

export const OWNERS: Owner[] = [
  {
    name: "factory",
    owns: ["docs/domains/factory/**", "tools/kore/src/factory/**"],
  },
  {
    name: "images",
    owns: ["docs/domains/images/**", "tools/kore/src/images/**"],
  },
  { name: "platform", owns: ["AGENTS.md"] },
  {
    name: "ship-an-app",
    owns: ["tools/kore/integration/contracts/ship-an-app/**"],
  },
];

export function input(overrides: Partial<PrPathsInput> = {}): PrPathsInput {
  return {
    pr: 12,
    linked: oneIssue(["product-factory"]),
    changed: [],
    rows: ROWS,
    owners: OWNERS,
    ...overrides,
  };
}

export function oneIssue(labels: readonly string[]): LinkedIssue {
  return { status: "one", number: 34, labels };
}
