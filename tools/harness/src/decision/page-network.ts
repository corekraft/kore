import {
  PAGE_ATTRIBUTES,
  PAGE_CSP,
  PAGE_CSP_HTTP_EQUIV,
  PAGE_ELEMENTS,
} from "./page-allow-list.js";
import { markupProblems } from "./page-markup.js";
import { isPolicyMeta } from "./page-policy.js";
import {
  type Attribute,
  type Element,
  elementsIn,
  showElement,
} from "./page-parse.js";

const STYLE_BLOCK = /<style\b([\s\S]*?)(?:<\/style\s*>|$)/gi;
const CSS_COMMENT = /\/\*|\*\//;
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

function attributeAllowed(
  element: Element,
  { key, value }: Attribute,
): boolean {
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
    case "http-equiv":
      return element.name === "meta" && value === PAGE_CSP_HTTP_EQUIV;
    case "name":
      return element.name === "meta" && isViewport(element);
    case "content":
      return (
        element.name === "meta" &&
        (isViewport(element) || isPolicyMeta(element))
      );
    default:
      return false;
  }
}

function attributeProblem(
  element: Element,
  attribute: Attribute,
): string | undefined {
  const { key, value } = attribute;
  const shown = showElement(element);
  if (key.startsWith("on")) {
    return `${shown} uses ${key}, which runs code when the reader acts`;
  }
  if (!isPlainText(key) && ENCODED.test(value)) {
    return `${shown} hides an address in an entity or a css escape in ${key}, which the page does not allow`;
  }
  if (!attributeAllowed(element, attribute)) {
    return `${shown} uses ${key}, which the page's attribute allow-list does not include`;
  }
  if (key.includes("<") || value.includes("<")) {
    return `${shown} holds a < in ${key}, which the page does not allow`;
  }
  if (key === "content" && isPolicyMeta(element) && value !== PAGE_CSP) {
    return `${shown} sets a Content-Security-Policy other than the page's exact policy, which the page does not allow`;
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
  if (CSS_COMMENT.test(css)) {
    problems.push(
      `${where} holds a css comment, which the page does not allow`,
    );
  }
  for (const [rule] of css.matchAll(CSS_AT_RULE)) {
    problems.push(
      `${where} uses the css ${rule}, which the page does not allow`,
    );
  }
  for (const match of css.matchAll(CSS_CALL)) {
    const [, name = ""] = match;
    const rest = css.slice((match.index ?? 0) + match[0].length);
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
  const problems = elementsIn(html).flatMap(elementProblems);
  return [...problems, ...styleProblems(html), ...markupProblems(html)];
}

export { policyProblems } from "./page-policy.js";
