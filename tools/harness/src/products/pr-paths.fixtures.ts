// The fixture table and owners the pr-paths specs share: a product table with one row of each kind, the owners
// their globs name, and the audit input for PR #12. Only data and builders live here; each spec mocks node's
// matchesGlob itself, with fakeGlob, so the glob fake stays beside the spec that installs it.

import type { LinkedIssue, Owner, PrPathsInput } from "./pr-paths.js";
import type { ProductRow } from "./table.js";

/** A fake of node's matchesGlob: a `dir/**` glob matches files under dir, any other glob matches only itself. */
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

/** The audit's input for PR #12 over the fixture table, with the given fields replaced. */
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

/** The linked issue the body of PR #12 names: exactly one, number 34, with the given labels. */
export function oneIssue(labels: readonly string[]): LinkedIssue {
  return { status: "one", number: 34, labels };
}
