// The capability and glossary check (ADR 0193). Every problem the parser found in a domain document is a finding, since the parser already names each file, capability and fix. A term one domain glossary defines twice is a finding at its second definition; a term two glossaries define is a pair the context map lists, not a finding. Pure over its input, so it reads no file.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { DomainCheck } from "./domain-checks.js";
import type { Glossary } from "./domain-glossaries.js";
import type { Finding } from "./markdown.js";

const FIX_TERM =
  "keep one definition; a term with two meanings is listed as a pair in docs/domains/context-map.md";

/** A term's key: its words in lower case, single-spaced, so one term matches however it is written. */
const keyOf = (term: string): string =>
  term.toLowerCase().split(/\s+/).join(" ");

/** The findings for each term a glossary defines again: at each later definition, naming the first line that defines it. */
function repeatedTerms(glossary: Glossary): Finding[] {
  const firstLine = new Map<string, number>();
  const findings: Finding[] = [];
  for (const { term, line } of glossary.terms) {
    const key = keyOf(term);
    const first = firstLine.get(key);
    if (first === undefined) {
      firstLine.set(key, line);
    } else {
      findings.push({
        file: glossary.file,
        line,
        message: `term ${term} is defined twice in this glossary, first at line ${first}`,
        fix: FIX_TERM,
      });
    }
  }
  return findings;
}

/** The parser's problems on domain documents, and each term a glossary defines twice, as findings. */
export const capabilityGlossaryCheck: DomainCheck = ({
  documents,
  glossaries,
}) => ({
  findings: [
    ...documents.problems,
    ...glossaries.flatMap((glossary) => repeatedTerms(glossary)),
  ],
  warnings: [],
  details: [],
});
