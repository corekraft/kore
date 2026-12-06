export interface Attribute {
  readonly key: string;
  readonly value: string;
}

export interface Element {
  readonly name: string;
  readonly attributes: readonly Attribute[];
}

const OPEN = /<(?=[a-zA-Z])/g;
const NAME = /[a-zA-Z][^\s/>]*/y;
const SPACE = /\s/;
const NAME_END = /[\s/>=]/;
const VALUE_END = /[\s>]/;

function skipSpace(html: string, from: number): number {
  let at = from;
  while (at < html.length && SPACE.test(html.charAt(at))) {
    at += 1;
  }
  return at;
}

function valueAt(
  html: string,
  from: number,
): { readonly value: string; readonly next: number } {
  const equals = skipSpace(html, from);
  if (html.charAt(equals) !== "=") {
    return { value: "", next: from };
  }
  const start = skipSpace(html, equals + 1);
  const quote = html.charAt(start);
  if (quote === '"' || quote === "'") {
    const close = html.indexOf(quote, start + 1);
    const end = close === -1 ? html.length : close;
    return { value: html.slice(start + 1, end), next: end + 1 };
  }
  let end = start;
  while (end < html.length && !VALUE_END.test(html.charAt(end))) {
    end += 1;
  }
  return { value: html.slice(start, end), next: end };
}

function attributesFrom(html: string, from: number): Attribute[] {
  const attributes: Attribute[] = [];
  let at = from;
  while (at < html.length && html.charAt(at) !== ">") {
    const char = html.charAt(at);
    if (SPACE.test(char) || char === "/") {
      at += 1;
      continue;
    }
    let keyEnd = at + 1;
    while (keyEnd < html.length && !NAME_END.test(html.charAt(keyEnd))) {
      keyEnd += 1;
    }
    const { value, next } = valueAt(html, keyEnd);
    attributes.push({ key: html.slice(at, keyEnd).toLowerCase(), value });
    at = next;
  }
  return attributes;
}

function elementAt(html: string, open: number): Element {
  NAME.lastIndex = open + 1;
  const name = (NAME.exec(html)?.[0] ?? "").toLowerCase();
  const attributes = attributesFrom(html, open + 1 + name.length);
  return { name, attributes };
}

export function elementsIn(html: string): Element[] {
  return [...html.matchAll(OPEN)].map((match) =>
    elementAt(html, match.index ?? 0),
  );
}

export function showElement({ name, attributes }: Element): string {
  const shown = attributes
    .map(({ key, value }) => ` ${key}="${value}"`)
    .join("");
  return `<${name}${shown}>`;
}
