const DECLARATION = /<!(?!doctype\b)|<\?/i;
const STRAY_END = /<\/(?![a-z][\w-]*\s*>)/i;
const TITLE = /<title\b[^>]*>([\s\S]*?)(<\/title\s*>|$)/gi;

export function markupProblems(html: string): string[] {
  const problems: string[] = [];
  if (DECLARATION.test(html)) {
    problems.push(
      "the page holds a comment, declaration or processing instruction, which the page does not allow",
    );
  }
  if (STRAY_END.test(html)) {
    problems.push(
      "the page holds a closing tag that is not a plain </name>, which the page does not allow",
    );
  }
  for (const [, content = "", close = ""] of html.matchAll(TITLE)) {
    if (content.includes("<")) {
      problems.push("a title holds a tag, which the page does not allow");
    }
    if (close === "") {
      problems.push(
        "a title is not closed, so the rest of the page would read as its text",
      );
    }
  }
  return problems;
}
