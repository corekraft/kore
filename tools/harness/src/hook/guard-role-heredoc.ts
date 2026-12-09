import { withoutRegexLiterals } from "./guard-role-reach.js";

const OPERATOR = /<<(-?)\s*(['"])([A-Za-z_]\w*)\2/y;
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const DATA_RECEIVERS = new Set(["cat", "tee"]);
const FD_REDIRECT = /\d*>&\S*/g;
const FILE_REDIRECT = /(?:^|[^\d])>|(?:^|\s)1>|&>/;

interface Operator {
  at: number;
  match: RegExpExecArray;
}

function scanLine(
  line: string,
  open: string | null,
): { found: Operator | undefined; quote: string | null } {
  let quote = open;
  let found: Operator | undefined;
  for (let i = 0; i < line.length; i++) {
    const char = line[i] ?? "";
    if (quote !== null) {
      if (char === "\\" && quote !== "'") {
        i++;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === "\\") {
      i++;
    } else if ("'\"`".includes(char)) {
      quote = char;
    } else if (char === "#" && (i === 0 || /\s/.test(line[i - 1] ?? ""))) {
      break;
    } else if (line.startsWith("<<", i)) {
      OPERATOR.lastIndex = i;
      const match = OPERATOR.exec(line);
      found ??= match === null ? undefined : { at: i, match };
      i += match === null ? 1 : match[0].length - 1;
    }
  }
  return { found, quote };
}

function dataCall(line: string, operator: Operator) {
  const call = (
    line
      .slice(0, operator.at)
      .split(/&&|\|\||;|\|/)
      .pop() ?? ""
  ).trim();
  const words = call.split(/\s+/);
  const first = words.findIndex((word) => !ASSIGNMENT.test(word));
  const tail = line.slice(operator.at + operator.match[0].length);
  return {
    name: words[first],
    args: [
      ...words.slice(first + 1),
      ...(tail.split(/&&|\|\||;/)[0] ?? "").split(/\s+/),
    ].filter((word) => word !== ""),
    text: `${call} ${tail}`.replace(FD_REDIRECT, " "),
    tail,
  };
}

function receivesData(line: string, operator: Operator): boolean {
  const { name, tail } = dataCall(line, operator);
  return (
    name !== undefined &&
    DATA_RECEIVERS.has(name) &&
    !tail.includes("|") &&
    !line.endsWith("\\")
  );
}

function goesToFile(line: string, operator: Operator): boolean {
  const { name, args, text } = dataCall(line, operator);
  return (
    FILE_REDIRECT.test(text) ||
    (name === "tee" && args.some((word) => !word.startsWith("-")))
  );
}

export function withoutDataHeredocs(command: string): string {
  const lines = command.split("\n");
  const kept: string[] = [];
  let open: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    kept.push(line);
    const { found, quote } = scanLine(line, open);
    open = quote;
    if (found === undefined || quote !== null || !receivesData(line, found)) {
      continue;
    }
    const end = lines.findIndex(
      (body, at) =>
        at > i &&
        (found.match[1] === "-" ? body.replace(/^\t+/, "") : body) ===
          found.match[3],
    );
    if (end <= i) {
      continue;
    }
    if (goesToFile(line, found)) {
      kept.push(...lines.slice(i + 1, end).map(withoutRegexLiterals));
      kept.push(lines[end] ?? "");
    }
    i = end;
  }
  return kept.join("\n");
}
