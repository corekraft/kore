export interface GlossaryTerm {
  term: string;
  line: number;
}

const DEFINITION = /^\*\*\s*([^*]+?)\s*\*\*:/;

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
