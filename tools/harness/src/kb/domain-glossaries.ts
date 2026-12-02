import type { TreeDeps } from "./findings.js";
import { termsOf, type GlossaryTerm } from "./glossary-terms.js";

export interface Glossary {
  file: string;
  domain: string;
  terms: GlossaryTerm[];
}

const GLOSSARY = /^docs\/domains\/([^/]+)\/GLOSSARY\.md$/;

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
