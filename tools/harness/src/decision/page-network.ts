const TAG = /<([a-zA-Z][\w-]*)\b([^>]*)>/g;
const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
const WEB = /(^|[\s,'"(])(https?:)?\/\//i;
const LOADED = new Set(["src", "srcset", "poster", "data"]);
const LINKED = new Set(["href", "xlink:href"]);
const IMPORT = /@import\b/i;
const CSS_URL = /url\(\s*['"]?\s*(https?:)?\/\//i;

function attributesOf(text: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, key = "", double, single, bare] of text.matchAll(ATTRIBUTE)) {
    attributes.set(key.toLowerCase(), double ?? single ?? bare ?? "");
  }
  return attributes;
}

function tagProblems(
  tag: string,
  attributes: ReadonlyMap<string, string>,
): string[] {
  const shown = `<${tag}${[...attributes].map(([key, value]) => ` ${key}="${value}"`).join("")}>`;
  if (tag === "script" && attributes.has("src")) {
    return [`${shown} loads an external script`];
  }
  if (tag === "link" && /stylesheet/i.test(attributes.get("rel") ?? "")) {
    return [`${shown} loads a stylesheet`];
  }
  return [...attributes]
    .filter(
      ([key, value]) =>
        WEB.test(value) &&
        (LOADED.has(key) || (LINKED.has(key) && tag !== "a")),
    )
    .map(() => `${shown} loads from the network`);
}

export function networkLoads(html: string): string[] {
  const problems: string[] = [];
  for (const [, name = "", attributes = ""] of html.matchAll(TAG)) {
    problems.push(...tagProblems(name.toLowerCase(), attributesOf(attributes)));
  }
  if (IMPORT.test(html)) {
    problems.push("an @import loads a stylesheet from elsewhere");
  }
  if (CSS_URL.test(html)) {
    problems.push("a css url() loads from the network");
  }
  return problems;
}
