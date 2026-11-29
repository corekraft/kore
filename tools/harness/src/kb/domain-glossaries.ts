// Each domain's GLOSSARY.md read into the terms it defines, in path order. Only a glossary directly under docs/domains/<domain>/ is read, and a file the tree cannot read is skipped.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { TreeDeps } from "./findings.js";
import { termsOf, type GlossaryTerm } from "./glossary-terms.js";

/** A domain's glossary: its file, its domain, and the terms it defines. */
export interface Glossary {
  file: string;
  domain: string;
  terms: GlossaryTerm[];
}

const GLOSSARY = /^docs\/domains\/([^/]+)\/GLOSSARY\.md$/;

/** Every domain glossary in the tree, read in path order so each finding is stable. */
export function readGlossaries(deps: TreeDeps): Glossary[] {
  const glossaries: Glossary[] = [];
  for (const file of [...deps.files()].sort()) {
    const domain = GLOSSARY.exec(file)?.[1];
    if (domain === undefined) {
      continue;
    }
    const text = deps.read(file);
    if (text !== null) {
      glossaries.push({ file, domain, terms: termsOf(text) });
    }
  }
  return glossaries;
}
