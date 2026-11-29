// The front matter block of a domain document: its key entries, the flow lists among them, and the usual document fields. A malformed block is a finding that names its file and its fix.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { FlowError, parseFlow, type Flow } from "./flow-value.js";
import { DATE, finding, type Finding } from "./markdown.js";

/** One front matter entry: its key, the line of the key, and the value's text including its continuation lines. */
export interface Entry {
  key: string;
  line: number;
  text: string;
}

const KEY = /^([A-Za-z][\w-]*):(.*)$/;
const FIX_FRONTMATTER =
  "start the file with a --- block of key: value lines and flow lists, closed by ---";

export const isList = (value: Flow | undefined): value is readonly Flow[] =>
  Array.isArray(value);

/** How many flow brackets are still open in `text`, ignoring any inside a quoted string. */
function openDepth(text: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (const char of text) {
    if (quote !== null) {
      quote = char === quote ? null : quote;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "[" || char === "{") {
      depth++;
    } else if (char === "]" || char === "}") {
      depth--;
    }
  }
  return depth;
}

/** The front matter entries of a file, each key once; null when the file has no closed front matter. */
export function entriesOf(
  file: string,
  markdown: string,
  problems: Finding[],
): Map<string, Entry> | null {
  const lines = markdown.split("\n");
  const close = lines.indexOf("---", 1);
  if (lines[0] !== "---" || close === -1) {
    problems.push(finding(file, 1, "frontmatter is missing", FIX_FRONTMATTER));
    return null;
  }
  const entries = new Map<string, Entry>();
  let current: Entry | null = null;
  for (let index = 1; index < close; index++) {
    const text = lines[index] ?? "";
    // A flow value still open takes every line until its brackets close, even a closing ] at column 0.
    const open: boolean = current !== null && openDepth(current.text) > 0;
    const match: RegExpExecArray | null = open ? null : KEY.exec(text);
    if (match) {
      const key: string = match[1] ?? "";
      if (entries.has(key)) {
        problems.push(
          finding(
            file,
            index + 1,
            `frontmatter ${key} appears twice`,
            `keep one ${key}: entry`,
          ),
        );
      }
      current = { key, line: index + 1, text: match[2] ?? "" };
      entries.set(key, current);
    } else if (
      current !== null &&
      (open || text.trim() === "" || /^\s/.test(text))
    ) {
      current.text += `\n${text}`;
    } else if (text.trim() !== "") {
      problems.push(
        finding(
          file,
          index + 1,
          `frontmatter line ${index + 1} is not a key`,
          "write each entry as key: value at the start of a line",
        ),
      );
    }
  }
  return entries;
}

/** A flow list from an entry, or null after reporting that it is not one or is malformed. */
export function listOf(
  file: string,
  entry: Entry,
  fix: string,
  problems: Finding[],
): readonly Flow[] | null {
  const text = entry.text.trim();
  if (!text.startsWith("[")) {
    problems.push(
      finding(
        file,
        entry.line,
        `frontmatter ${entry.key} is not a flow list`,
        fix,
      ),
    );
    return null;
  }
  try {
    const flow = parseFlow(text);
    return isList(flow) ? flow : null;
  } catch (error) {
    if (!(error instanceof FlowError)) {
      throw error;
    }
    problems.push(
      finding(
        file,
        entry.line,
        `frontmatter ${entry.key} is not a valid list: ${error.message}`,
        fix,
      ),
    );
    return null;
  }
}

/** The usual document fields: status and summary as text, last-verified as a date. */
export function documentProblems(
  file: string,
  entries: Map<string, Entry>,
): Finding[] {
  const problems: Finding[] = [];
  for (const key of ["status", "summary"]) {
    if ((entries.get(key)?.text.trim() ?? "") === "") {
      problems.push(
        finding(file, 1, `frontmatter ${key} is missing`, `add a ${key}: line`),
      );
    }
  }
  const verified = entries.get("last-verified");
  if (verified === undefined) {
    problems.push(
      finding(
        file,
        1,
        "frontmatter last-verified is missing",
        "add a last-verified: line with a YYYY-MM-DD date",
      ),
    );
  } else if (!DATE.test(verified.text.trim())) {
    problems.push(
      finding(
        file,
        verified.line,
        `frontmatter last-verified is ${verified.text.trim()}`,
        "use a YYYY-MM-DD date",
      ),
    );
  }
  return problems;
}
