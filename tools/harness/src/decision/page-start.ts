import {
  PAGE_CSP,
  PAGE_CSP_HTTP_EQUIV,
  PAGE_CSP_TAG,
} from "./page-allow-list.js";
import type { Element, Tag } from "./page-parse.js";

export const PAGE_CHARSET_TAG = `<meta charset="utf-8">`;
export const PAGE_VIEWPORT_TAG = `<meta name="viewport" content="width=device-width, initial-scale=1">`;
export const PAGE_START = `<!doctype html><html lang="en"><head>${PAGE_CHARSET_TAG}${PAGE_VIEWPORT_TAG}${PAGE_CSP_TAG}`;

type Stage = "doctype" | "html" | "head" | "meta";

const NEEDED: Readonly<Record<Stage, string>> = {
  doctype: "<!doctype html>",
  html: `<html lang="en">`,
  head: "<head>",
  meta: "a meta charset, a meta viewport or the Content-Security-Policy meta",
};

const START_NAMES = ["html", "head", "body"] as const;

export function isViewport(element: Element): boolean {
  return element.attributes.some(
    ({ key, value }) =>
      key === "name" && value.trim().toLowerCase() === "viewport",
  );
}

export function isPolicyMeta(element: Element): boolean {
  return (
    element.name === "meta" &&
    element.attributes.some(
      ({ key, value }) => key === "http-equiv" && value === PAGE_CSP_HTTP_EQUIV,
    )
  );
}

export function isExactPolicy(element: Element): boolean {
  return (
    isPolicyMeta(element) &&
    element.attributes.some(
      ({ key, value }) => key === "content" && value === PAGE_CSP,
    )
  );
}

function isStart(tag: Tag, name: string): boolean {
  return tag.kind === "open" && tag.name === name;
}

function isCharset(tag: Tag): boolean {
  return (
    isStart(tag, "meta") && tag.attributes.some(({ key }) => key === "charset")
  );
}

function metaKind(tag: Tag): "charset" | "viewport" | undefined {
  if (isCharset(tag)) {
    return "charset";
  }
  return isStart(tag, "meta") && isViewport(tag) ? "viewport" : undefined;
}

function shown(tag: Tag): string {
  if (tag.kind === "text") {
    return "text";
  }
  if (tag.kind === "comment") {
    return "a comment";
  }
  if (tag.kind === "doctype") {
    return "a doctype";
  }
  if (tag.kind === "close") {
    return `</${tag.name}>`;
  }
  const parts = [
    tag.name,
    ...tag.attributes.map(({ key, value }) => `${key}="${value}"`),
  ];
  return `<${parts.join(" ")}>`;
}

function advance(stage: Stage, tag: Tag, seen: Set<string>): Stage | undefined {
  if (stage === "doctype") {
    return tag.kind === "doctype" ? "html" : undefined;
  }
  if (stage === "html") {
    return isStart(tag, "html") &&
      tag.attributes.every(({ key }) => key === "lang")
      ? "head"
      : undefined;
  }
  if (stage === "head") {
    return isStart(tag, "head") ? "meta" : undefined;
  }
  const kind = metaKind(tag);
  if (kind === undefined || seen.has(kind)) {
    return undefined;
  }
  seen.add(kind);
  return "meta";
}

function refusal(
  tags: readonly Tag[],
  found: Tag | undefined,
  stage: Stage,
): string {
  const absent =
    (stage === "html" || stage === "head") &&
    !tags.some((tag) => isStart(tag, stage));
  if (absent) {
    return `the page has no <${stage}> start tag; the page must start with ${PAGE_START}`;
  }
  const what = found === undefined ? "the page ends" : `${shown(found)} comes`;
  return `${what} where the page needs ${NEEDED[stage]}; the page must start with ${PAGE_START}, and nothing else before the Content-Security-Policy meta`;
}

export function startProblem(tags: readonly Tag[]): string | undefined {
  const seen = new Set<string>();
  let stage: Stage = "doctype";
  for (const tag of tags) {
    if (stage === "meta" && isExactPolicy(tag)) {
      return undefined;
    }
    const next = advance(stage, tag, seen);
    if (next === undefined) {
      return refusal(tags, tag, stage);
    }
    stage = next;
  }
  return refusal(tags, undefined, stage);
}

function duplicateProblems(tags: readonly Tag[]): string[] {
  return START_NAMES.flatMap((name) => {
    const count = tags.filter((tag) => isStart(tag, name)).length;
    return count > 1
      ? [`the page has ${count} <${name}> start tags; keep one`]
      : [];
  });
}

function betweenProblems(tags: readonly Tag[]): string[] {
  const headEnd = tags.findIndex(
    (tag) => tag.kind === "close" && tag.name === "head",
  );
  const bodyAt = tags.findIndex((tag) => isStart(tag, "body"));
  if (headEnd === -1 || bodyAt < headEnd) {
    return [];
  }
  const [between] = tags.slice(headEnd + 1, bodyAt);
  return between === undefined
    ? []
    : [
        `${shown(between)} comes between </head> and <body>; browsers start the body there, so remove it`,
      ];
}

export function skeletonProblems(tags: readonly Tag[]): string[] {
  return [...duplicateProblems(tags), ...betweenProblems(tags)];
}
