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
const IMPORT = /@import\b/i;
const CSS_URL = /url\s*\(([^)]*)/gi;
const CSS_FUNCTION = /(?:^|[^\w-])(?:-webkit-)?(?:image-set|image|src)\s*\(/i;
const STYLE_BLOCK = /<style\b[\s\S]*?(?:<\/style\s*>|$)/gi;
const CSS_LOCAL =
  /^\s*(['"]?)(?:#[\w-]*|data:image\/(?:png|gif|jpeg|webp);base64,[A-Za-z0-9+/=]*)\1\s*$/;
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

function elementProblems(element: Element): string[] {
  const refused = REFUSED_ELEMENTS.get(element.name);
  if (refused !== undefined) {
    return [`<${element.name}> ${refused}`];
  }
  if (!PAGE_ELEMENTS.has(element.name)) {
    return [`<${element.name}> is not an element the page allows`];
  }
  return element.attributes.flatMap((attribute) => {
    const problem = attributeProblem(element, attribute);
    return problem === undefined ? [] : [problem];
  });
}

function documentProblems(html: string): string[] {
  const problems: string[] = [];
  if (IMPORT.test(html)) {
    problems.push("an @import loads a stylesheet from elsewhere");
  }
  for (const [, argument = ""] of html.matchAll(CSS_URL)) {
    if (!CSS_LOCAL.test(argument)) {
      problems.push(
        `a css url(${argument.trim()}) loads from elsewhere than an in-page anchor or an inline image`,
      );
    }
  }
  if (CSS_FUNCTION.test(html)) {
    problems.push(
      "a css image function can load an address the page does not allow",
    );
  }
  for (const block of html.match(STYLE_BLOCK) ?? []) {
    if (ENCODED.test(block)) {
      problems.push(
        "a style block uses an entity or a css escape, which can hide an address",
      );
    }
  }
  return problems;
}

export function networkLoads(html: string): string[] {
  const problems = [...html.matchAll(OPEN)].flatMap((match) =>
    elementProblems(elementAt(html, match.index ?? 0)),
  );
  return [...problems, ...documentProblems(html)];
}
