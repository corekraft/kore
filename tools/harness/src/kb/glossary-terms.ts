// The terms a domain glossary defines: each line that starts with a bold term and a colon, as the root GLOSSARY.md writes one (`**Term**:`), is one definition, with the line it starts on. Pure: the glossary text comes in, the terms go out.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

/** One term a glossary defines, with the line of its definition (1-based). */
export interface GlossaryTerm {
  term: string;
  line: number;
}

const DEFINITION = /^\*\*\s*([^*]+?)\s*\*\*:/;

/** Every definition in a glossary's text, in line order. */
export function termsOf(markdown: string): GlossaryTerm[] {
  const terms: GlossaryTerm[] = [];
  markdown.split("\n").forEach((text, index) => {
    const term = DEFINITION.exec(text)?.[1];
    if (term !== undefined) {
      terms.push({ term, line: index + 1 });
    }
  });
  return terms;
}
