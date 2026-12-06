const HEADING = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;

export const QUESTION_LABEL =
  "the one-line question with its recommendation and cost";
export const DIAGRAM_LABEL = "an inline svg diagram";
export const OPTIONS_LABEL = "Your options";
export const RECOMMENDED_LABEL = "one option marked recommended";
export const REPLY_LABEL =
  "How to answer with the exact reply in a code or pre block";

interface Section {
  readonly heading: string;
  readonly body: string;
}

export function textOf(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sectionsOf(html: string): Section[] {
  const headings = [...html.matchAll(HEADING)];
  return headings.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = headings[index + 1]?.index ?? html.length;
    return {
      heading: textOf(match[1] ?? ""),
      body: html.slice(start, end),
    };
  });
}

function namedSection(
  sections: readonly Section[],
  pattern: RegExp,
): Section | undefined {
  return sections.find((section) => pattern.test(section.heading));
}

function optionsProblems(sections: readonly Section[]): string[] {
  const options = namedSection(sections, /options/i);
  if (options === undefined) {
    return [OPTIONS_LABEL];
  }
  return /\brecommended\b/i.test(textOf(options.body))
    ? []
    : [RECOMMENDED_LABEL];
}

function replyProblems(sections: readonly Section[]): string[] {
  const reply = namedSection(sections, /how to answer/i);
  const hasBlock = reply !== undefined && /<(pre|code)[\s>]/i.test(reply.body);
  return hasBlock ? [] : [REPLY_LABEL];
}

function questionProblems(html: string): string[] {
  const text = textOf(html);
  const stated =
    /in one line:/i.test(text) &&
    /recommendation:/i.test(text) &&
    /cost/i.test(text);
  return stated ? [] : [QUESTION_LABEL];
}

export function missingSections(html: string): string[] {
  const sections = sectionsOf(html);
  const problems: string[] = [...questionProblems(html)];
  if (namedSection(sections, /^intent\b/i) === undefined) {
    problems.push("Intent");
  }
  if (!/<svg[\s>]/i.test(html)) {
    problems.push(DIAGRAM_LABEL);
  }
  problems.push(...optionsProblems(sections));
  problems.push(...replyProblems(sections));
  if (namedSection(sections, /evidence/i) === undefined) {
    problems.push("Evidence");
  }
  return problems;
}
