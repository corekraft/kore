import { readDomainDocuments, type TreeDeps } from "../kb/index.js";

const CAPABILITY_LIST = /^docs\/domains\/([^/]+)\/CAPABILITIES\.md$/;

export function knownCapabilities(deps: TreeDeps): Map<string, Set<string>> {
  const known = new Map<string, Set<string>>();
  for (const file of deps.files()) {
    const domain = CAPABILITY_LIST.exec(file)?.[1];
    if (domain !== undefined) {
      known.set(domain, new Set());
    }
  }
  for (const { domain, id } of readDomainDocuments(deps).capabilities) {
    known.get(domain)?.add(id);
  }
  return known;
}
