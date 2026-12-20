import type { CapabilityStatus } from "../kb/index.js";

type Kind = "open" | "close" | "colon" | "comma" | "value";

interface Token {
  kind: Kind;
  text: string;
  start: number;
  end: number;
  quoted: boolean;
}

interface Replacement {
  start: number;
  end: number;
  text: string;
}

interface Frame {
  kind: "list" | "map";
  capability: boolean;
  state: "key" | "colon" | "value" | "comma";
  key: string;
  values: Map<string, Token>;
}

const PUNCTUATION: Record<string, Kind> = {
  "{": "open",
  "[": "open",
  "}": "close",
  "]": "close",
  ":": "colon",
  ",": "comma",
};

const SPACE = /\s/;

function tokenize(text: string, from: number): Token[] {
  const tokens: Token[] = [];
  let at = from;
  while (at < text.length) {
    const char = text.charAt(at);
    if (SPACE.test(char)) {
      at++;
    } else if (PUNCTUATION[char] !== undefined) {
      tokens.push({
        kind: PUNCTUATION[char],
        text: char,
        start: at,
        end: at + 1,
        quoted: false,
      });
      at++;
    } else if (char === '"') {
      let end = at + 1;
      while (end < text.length && text.charAt(end) !== '"') {
        end += text.charAt(end) === "\\" ? 2 : 1;
      }
      end = Math.min(end + 1, text.length);
      tokens.push({
        kind: "value",
        text: text.slice(at, end),
        start: at,
        end,
        quoted: true,
      });
      at = end;
    } else {
      let end = at;
      while (
        end < text.length &&
        !SPACE.test(text.charAt(end)) &&
        PUNCTUATION[text.charAt(end)] === undefined &&
        text.charAt(end) !== '"'
      ) {
        end++;
      }
      tokens.push({
        kind: "value",
        text: text.slice(at, end),
        start: at,
        end,
        quoted: false,
      });
      at = end;
    }
  }
  return tokens;
}

function valueOf(token: Token): string {
  if (!token.quoted) {
    return token.text;
  }
  try {
    const parsed: unknown = JSON.parse(token.text);
    return typeof parsed === "string" ? parsed : token.text;
  } catch {
    return token.text;
  }
}

function listStart(text: string): number {
  const lines = text.split("\n");
  if (lines[0] !== "---") {
    return -1;
  }
  let offset = lines[0].length + 1;
  for (const line of lines.slice(1)) {
    if (line === "---") {
      return -1;
    }
    if (line.startsWith("capabilities:")) {
      return offset + "capabilities:".length;
    }
    offset += line.length + 1;
  }
  return -1;
}

const TOKEN_BY_RUNG: Readonly<Record<CapabilityStatus, string>> = {
  decided: "decided",
  contract: "contract",
  built: "built-dark",
  proven: "proven",
  live: "live",
};

function replacementFor(
  frame: Frame,
  statuses: ReadonlyMap<string, CapabilityStatus>,
): Replacement | undefined {
  const id = frame.values.get("id");
  const status = frame.values.get("status");
  const rung = id === undefined ? undefined : statuses.get(valueOf(id));
  if (status === undefined || rung === undefined) {
    return undefined;
  }
  const token = TOKEN_BY_RUNG[rung];
  return {
    start: status.start,
    end: status.end,
    text: status.quoted ? JSON.stringify(token) : token,
  };
}

function open(stack: Frame[], token: Token, capability: boolean): void {
  stack.push({
    kind: token.text === "{" ? "map" : "list",
    capability,
    state: "key",
    key: "",
    values: new Map(),
  });
}

function feedMap(map: Frame, token: Token, stack: Frame[]): void {
  if (map.state === "key" && token.kind === "value") {
    map.key = valueOf(token);
    map.state = "colon";
  } else if (map.state === "colon" && token.kind === "colon") {
    map.state = "value";
  } else if (map.state === "value" && token.kind === "value") {
    map.values.set(map.key, token);
    map.state = "comma";
  } else if (map.state === "value" && token.kind === "open") {
    map.state = "comma";
    open(stack, token, false);
  } else if (map.state === "comma" && token.kind === "comma") {
    map.state = "key";
  }
}

function replacementsOf(
  tokens: readonly Token[],
  statuses: ReadonlyMap<string, CapabilityStatus>,
): Replacement[] {
  const found: Replacement[] = [];
  const stack: Frame[] = [];
  for (const token of tokens) {
    const top = stack.at(-1);
    if (top === undefined) {
      if (token.text !== "[") {
        break;
      }
      open(stack, token, false);
    } else if (token.kind === "close") {
      stack.pop();
      const replacement =
        top.kind === "map" && top.capability
          ? replacementFor(top, statuses)
          : undefined;
      if (replacement !== undefined) {
        found.push(replacement);
      }
      if (stack.length === 0) {
        break;
      }
    } else if (top.kind === "list") {
      if (token.kind === "open") {
        open(stack, token, stack.length === 1);
      }
    } else {
      feedMap(top, token, stack);
    }
  }
  return found;
}

export function rewriteStatuses(
  text: string,
  statuses: ReadonlyMap<string, CapabilityStatus>,
): string {
  const start = listStart(text);
  if (statuses.size === 0 || start === -1) {
    return text;
  }
  const replacements = replacementsOf(tokenize(text, start), statuses);
  return replacements
    .reverse()
    .reduce(
      (out, edit) => out.slice(0, edit.start) + edit.text + out.slice(edit.end),
      text,
    );
}
