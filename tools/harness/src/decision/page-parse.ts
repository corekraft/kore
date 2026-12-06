export interface Attribute {
  readonly key: string;
  readonly value: string;
}

export interface Element {
  readonly name: string;
  readonly attributes: readonly Attribute[];
}

export interface Tag extends Element {
  readonly kind: "open" | "close" | "text" | "doctype" | "comment";
  readonly selfClosing: boolean;
}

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

function attributesFrom(
  html: string,
  from: number,
): { readonly attributes: Attribute[]; readonly end: number } {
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
  return { attributes, end: at };
}

function nameAt(html: string, from: number): string {
  NAME.lastIndex = from;
  return (NAME.exec(html)?.[0] ?? "").toLowerCase();
}

function tagAt(
  html: string,
  open: number,
  closing: boolean,
): { readonly tag: Tag; readonly end: number } {
  const start = open + (closing ? 2 : 1);
  const name = nameAt(html, start);
  if (closing) {
    const close = html.indexOf(">", start + name.length);
    const end = close === -1 ? html.length : close + 1;
    return {
      tag: { kind: "close", name, attributes: [], selfClosing: false },
      end,
    };
  }
  const attributed = attributesFrom(html, start + name.length);
  return {
    tag: {
      kind: "open",
      name,
      attributes: attributed.attributes,
      selfClosing: html.charAt(attributed.end - 1) === "/",
    },
    end: attributed.end + 1,
  };
}

const TEXT: Tag = {
  kind: "text",
  name: "",
  attributes: [],
  selfClosing: false,
};
const DOCTYPE: Tag = {
  kind: "doctype",
  name: "doctype",
  attributes: [],
  selfClosing: false,
};
const COMMENT: Tag = {
  kind: "comment",
  name: "",
  attributes: [],
  selfClosing: false,
};

function hasText(run: string): boolean {
  return run.trim() !== "";
}

function markupAt(
  html: string,
  match: RegExpExecArray,
): { readonly tag: Tag; readonly end: number } {
  const start = match.index;
  const text = match[0].toLowerCase();
  if (text.startsWith("<!--")) {
    return { tag: COMMENT, end: start + match[0].length };
  }
  if (text.startsWith("<!doctype")) {
    return { tag: DOCTYPE, end: start + match[0].length };
  }
  return tagAt(html, start, match[1] === "/");
}

export function tagsIn(html: string): Tag[] {
  const tags: Tag[] = [];
  const markup = /<!--[\s\S]*?(?:-->|$)|<!doctype\b[^>]*>|<(\/?)(?=[a-zA-Z])/gi;
  let cursor = 0;
  for (
    let match = markup.exec(html);
    match !== null;
    match = markup.exec(html)
  ) {
    if (hasText(html.slice(cursor, match.index))) {
      tags.push(TEXT);
    }
    const { tag, end } = markupAt(html, match);
    tags.push(tag);
    cursor = end;
    markup.lastIndex = end;
  }
  if (hasText(html.slice(cursor))) {
    tags.push(TEXT);
  }
  return tags;
}

export function elementsIn(html: string): Element[] {
  return tagsIn(html).filter((tag) => tag.kind === "open");
}

export function showElement({ name, attributes }: Element): string {
  const shown = attributes
    .map(({ key, value }) => ` ${key}="${value}"`)
    .join("");
  return `<${name}${shown}>`;
}
