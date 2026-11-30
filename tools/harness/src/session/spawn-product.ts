// The product brief of an on-demand role's spawn (plan 18 Step 6, #2352): a researcher, challenger or judge spawned for
// a product item names that product's domain documents in its brief, read through the kb records (ADR 0193), so no
// standing product lead holds the expertise. An item with no product label names none.
// ADR: 0193

import { repositoryTree } from "../capability/index.js";
import { readDomainDocuments } from "../kb/index.js";
import type { CliDeps } from "../runtime/index.js";
import type { ProductBrief } from "./brief.js";
import { issueLabels } from "./spawn-labels.js";

/** The roles a product item spawns on demand: each gets its product's documents in its brief. */
export const ON_DEMAND_ROLES: ReadonlySet<string> = new Set([
  "researcher",
  "challenger",
  "judge",
]);

/** A product's label is `product-<slug>`, and its folder is `docs/domains/<slug>/` (the context map's slugs). */
const PRODUCT = "product-";

/**
 * The product brief for one spawn: an on-demand role with an idea looks up the idea's product; any other spawn reads
 * nothing and names none.
 */
export async function productBriefFor(
  deps: Pick<CliDeps, "runner" | "fs">,
  main: string,
  role: string,
  idea: string | undefined,
): Promise<ProductBrief | undefined> {
  if (idea === undefined || !ON_DEMAND_ROLES.has(role)) {
    return undefined;
  }
  return productBriefOf(deps, main, idea);
}

/**
 * The domain documents of the product an item carries, for its on-demand brief: the product's charter and capabilities
 * read from the kb records, and its glossary when the folder holds one. Undefined when the item has no product label
 * or the product has no folder (a cross-domain product), so the brief names none. `unread` when GitHub's label read
 * failed, so the brief says so rather than naming none.
 */
export async function productBriefOf(
  deps: Pick<CliDeps, "runner" | "fs">,
  main: string,
  idea: string,
): Promise<ProductBrief | undefined> {
  const labels = await issueLabels(deps.runner, main, idea);
  if (labels === undefined) {
    return { kind: "unread" };
  }
  const label = labels.find((name) => name.startsWith(PRODUCT));
  if (label === undefined) {
    return undefined;
  }
  const product = label.slice(PRODUCT.length);
  const tree = await repositoryTree(deps.runner, deps.fs, main);
  const { charters, capabilities } = readDomainDocuments(tree);
  const files = new Set([
    ...charters
      .filter((charter) => charter.domain === product)
      .map((charter) => charter.file),
    ...capabilities
      .filter((capability) => capability.domain === product)
      .map((capability) => capability.file),
  ]);
  const glossary = `docs/domains/${product}/GLOSSARY.md`;
  if (tree.files().includes(glossary)) {
    files.add(glossary);
  }
  if (files.size === 0) {
    return undefined;
  }
  return { kind: "documents", product, files: [...files].sort() };
}
