// Rewrites the status token of each named capability in a CAPABILITIES.md's front matter, and nothing else. The flow list is walked token by token, so a key named status inside another map, the rest of the front matter and the body are never touched (ADR 0193, #2281).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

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

/** A map or list being walked: a map records its top-level values by key, and a capability map is one directly inside the capabilities list. */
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

/** The tokens of a flow value from `from`: punctuation, quoted strings and bare scalars. */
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

/** A scalar's value: its text without the quotes of a quoted string. */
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

/** The offset just after `capabilities:` in the front matter, or -1 when there is none. */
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

/** The status token of a capability map, replaced when its id is named; the same quoting, a new rung. */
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
  return {
    start: status.start,
    end: status.end,
    text: status.quoted ? JSON.stringify(rung) : rung,
  };
}

/** Pushes a new frame; a map directly inside the capabilities list is a capability. */
function open(stack: Frame[], token: Token, capability: boolean): void {
  stack.push({
    kind: token.text === "{" ? "map" : "list",
    capability,
    state: "key",
    key: "",
    values: new Map(),
  });
}

/** One token inside a map: its keys, colons, values and commas, in that order; a nested container is walked as its own frame. */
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

/** Every replacement the walk finds in the capabilities list, in text order. */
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

/** The text with each named capability's status token replaced; every other byte is kept. */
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
