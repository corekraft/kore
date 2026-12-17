import type { DomainCheck } from "./domain-checks.js";
import type { Glossary } from "./domain-glossaries.js";
import type { Finding } from "./markdown.js";

const FIX_TERM =
  "keep one definition; a term with two meanings is listed as a pair in docs/domains/terms-with-two-meanings.md";

const keyOf = (term: string): string =>
  term.toLowerCase().split(/\s+/).join(" ");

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
