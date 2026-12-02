import { repositoryTree } from "../capability/index.js";
import { readDomainDocuments } from "../kb/index.js";
import type { CliDeps } from "../runtime/index.js";
import type { ProductBrief } from "./brief.js";
import { issueLabels } from "./spawn-labels.js";

export const ON_DEMAND_ROLES: ReadonlySet<string> = new Set([
  "researcher",
  "challenger",
  "judge",
]);

const PRODUCT = "product-";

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
