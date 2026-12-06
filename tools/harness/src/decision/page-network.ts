import { PAGE_ATTRIBUTES, PAGE_ELEMENTS } from "./page-allow-list.js";

interface Attribute {
  readonly key: string;
  readonly value: string;
}

interface Element {
  readonly name: string;
  readonly attributes: readonly Attribute[];
}

const OPEN = /<(?=[a-zA-Z])/g;
const NAME = /[a-zA-Z][^\s/>]*/y;
const SPACE = /\s/;
const NAME_END = /[\s/>=]/;
const VALUE_END = /[\s>]/;
const STYLE_BLOCK = /<style\b([\s\S]*?)(?:<\/style\s*>|$)/gi;
const CSS_COMMENT = /\/\*[\s\S]*?(?:\*\/|$)/g;
const CSS_AT_RULE = /@[\w-]*/g;
const CSS_CALL = /([\w-]+)\s*\(/g;
const CSS_LOCAL_URL = /^\s*(['"]?)#[\w-]*\1\s*$/;
const CSS_FUNCTIONS: ReadonlySet<string> = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "calc",
  "var",
  "min",
  "max",
  "clamp",
  "linear-gradient",
  "radial-gradient",
  "repeat",
  "minmax",
]);
const CSS_VALUED: ReadonlySet<string> = new Set([
  "style",
  "fill",
  "stroke",
  "filter",
  "mask",
  "clip-path",
  "marker-start",
  "marker-mid",
  "marker-end",
  "cursor",
  "flood-color",
  "lighting-color",
  "stop-color",
  "color-profile",
]);
const FRAGMENT = /^#[\w-]*$/;
const ISSUE_OR_PULL =
  /^https:\/\/github\.com\/corekraft\/kore\/(?:issues|pull)\/\d+$/;
const REPO_DOC =
  /^https:\/\/github\.com\/corekraft\/kore\/blob\/main\/docs\/(?!.*\.\.)[\w./-]+\.md$/;
const INLINE_IMAGE =
  /^data:image\/(?:png|gif|jpeg|webp);base64,[A-Za-z0-9+/=]*$/;

const PLAIN_TEXT = new Set([
  "id",
  "class",
  "lang",
  "title",
  "alt",
  "role",
  "width",
  "height",
  "viewbox",
  "d",
  "points",
  "x",
  "y",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "transform",
  "offset",
  "opacity",
  "stroke-width",
  "colspan",
  "rowspan",
]);
const ENCODED = /[&\\]/;

function isPlainText(key: string): boolean {
  return (
    PLAIN_TEXT.has(key) || key.startsWith("aria-") || key.startsWith("data-")
  );
}

const LINKED = new Set(["href", "xlink:href"]);
const REFUSED_ELEMENTS = new Map<string, string>([
  ["script", "runs a script"],
  ["iframe", "shows another page"],
  ["frame", "shows another page"],
  ["frameset", "shows other pages"],
  ["object", "loads an object from elsewhere"],
  ["embed", "loads a plugin from elsewhere"],
  ["applet", "loads a program from elsewhere"],
  ["base", "changes where every relative address points"],
  ["link", "loads a resource"],
  ["animate", "can set an address the page loads"],
  ["animatemotion", "can set an address the page loads"],
  ["animatetransform", "can set an address the page loads"],
  ["set", "can set an address the page loads"],
]);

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

function showElement({ name, attributes }: Element): string {
  const shown = attributes
    .map(({ key, value }) => ` ${key}="${value}"`)
    .join("");
  return `<${name}${shown}>`;
}

function linkAllowed(element: string, value: string): boolean {
  if (FRAGMENT.test(value)) {
    return true;
  }
  return element === "a" && (ISSUE_OR_PULL.test(value) || REPO_DOC.test(value));
}

function isViewport(element: Element): boolean {
  return element.attributes.some(
    ({ key, value }) =>
      key === "name" && value.trim().toLowerCase() === "viewport",
  );
}

function attributeAllowed(element: Element, key: string): boolean {
  if (
    PAGE_ATTRIBUTES.has(key) ||
    key.startsWith("aria-") ||
    key.startsWith("data-")
  ) {
    return true;
  }
  switch (key) {
    case "href":
    case "xlink:href":
      return element.name === "a";
    case "src":
      return element.name === "img";
    case "charset":
      return element.name === "meta";
    case "name":
    case "content":
      return element.name === "meta" && isViewport(element);
    default:
      return false;
  }
}

function attributeProblem(
  element: Element,
  { key, value }: Attribute,
): string | undefined {
  const shown = showElement(element);
  if (key.startsWith("on")) {
    return `${shown} uses ${key}, which runs code when the reader acts`;
  }
  if (!isPlainText(key) && ENCODED.test(value)) {
    return `${shown} hides an address in an entity or a css escape in ${key}, which the page does not allow`;
  }
  if (!attributeAllowed(element, key)) {
    return `${shown} uses ${key}, which the page's attribute allow-list does not include`;
  }
  if (key === "src" && !INLINE_IMAGE.test(value)) {
    return `${shown} loads an address that is not an inline image`;
  }
  if (LINKED.has(key) && !linkAllowed(element.name, value)) {
    return `${shown} links to an address other than an in-page anchor or the issue`;
  }
  return undefined;
}

function cssProblems(css: string, where: string): string[] {
  const problems: string[] = [];
  for (const [comment] of css.matchAll(CSS_COMMENT)) {
    if (/url|@/i.test(comment)) {
      problems.push(
        `${where} holds a css comment that names url or @, which the page does not allow`,
      );
    }
  }
  const bare = css.replace(CSS_COMMENT, "");
  for (const [rule] of bare.matchAll(CSS_AT_RULE)) {
    problems.push(
      `${where} uses the css ${rule}, which the page does not allow`,
    );
  }
  for (const match of bare.matchAll(CSS_CALL)) {
    const [, name = ""] = match;
    const rest = bare.slice((match.index ?? 0) + match[0].length);
    const close = rest.indexOf(")");
    const argument = close === -1 ? rest : rest.slice(0, close);
    const lowered = name.toLowerCase();
    if (lowered === "url") {
      if (!CSS_LOCAL_URL.test(argument)) {
        problems.push(
          `${where} has a css url(${argument.trim()}) that loads from elsewhere than an in-page #id`,
        );
      }
    } else if (!CSS_FUNCTIONS.has(lowered)) {
      problems.push(
        `${where} uses the css function ${name}(, which the page does not allow`,
      );
    }
  }
  return problems;
}

function styleProblems(html: string): string[] {
  return [...html.matchAll(STYLE_BLOCK)].flatMap(([, content = ""]) => {
    const problems: string[] = [];
    if (content.includes("<")) {
      problems.push(
        "a style element holds a tag, which the page does not allow",
      );
    }
    if (ENCODED.test(content)) {
      problems.push(
        "a style element uses an entity or a css escape, which can hide an address",
      );
    }
    return [...problems, ...cssProblems(content, "a style element")];
  });
}

function attributeProblems(element: Element, attribute: Attribute): string[] {
  const problem = attributeProblem(element, attribute);
  if (problem !== undefined) {
    return [problem];
  }
  return CSS_VALUED.has(attribute.key)
    ? cssProblems(attribute.value, showElement(element))
    : [];
}

function elementProblems(element: Element): string[] {
  const refused = REFUSED_ELEMENTS.get(element.name);
  if (refused !== undefined) {
    return [`<${element.name}> ${refused}`];
  }
  if (!PAGE_ELEMENTS.has(element.name)) {
    return [`<${element.name}> is not an element the page allows`];
  }
  return element.attributes.flatMap((attribute) =>
    attributeProblems(element, attribute),
  );
}

export function networkLoads(html: string): string[] {
  const problems = [...html.matchAll(OPEN)].flatMap((match) =>
    elementProblems(elementAt(html, match.index ?? 0)),
  );
  return [...problems, ...styleProblems(html)];
}
