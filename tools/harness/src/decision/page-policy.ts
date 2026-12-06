import {
  PAGE_CSP,
  PAGE_CSP_HTTP_EQUIV,
  PAGE_CSP_TAG,
} from "./page-allow-list.js";
import { type Element, type Tag, tagsIn } from "./page-parse.js";

const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const PLACE =
  "as the first element in head after <meta charset> and <meta viewport> (either order), before the title and style";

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

function isExactPolicy(element: Element): boolean {
  return (
    isPolicyMeta(element) &&
    element.attributes.some(
      ({ key, value }) => key === "content" && value === PAGE_CSP,
    )
  );
}

function isCharsetOrViewport(tag: Tag): boolean {
  return (
    tag.name === "meta" &&
    (tag.attributes.some(({ key }) => key === "charset") || isViewport(tag))
  );
}

function parentsOf(tags: readonly Tag[]): (number | undefined)[] {
  const parents: (number | undefined)[] = [];
  const open: { readonly at: number; readonly name: string }[] = [];
  for (const [at, tag] of tags.entries()) {
    if (tag.kind === "close") {
      const found = open.findLastIndex(({ name }) => name === tag.name);
      if (found !== -1) {
        open.length = found;
      }
      continue;
    }
    parents[at] = open.at(-1)?.at;
    if (
      tag.kind === "open" &&
      !VOID_ELEMENTS.has(tag.name) &&
      !tag.selfClosing
    ) {
      open.push({ at, name: tag.name });
    }
  }
  return parents;
}

function ancestorsOf(
  parents: readonly (number | undefined)[],
  at: number,
): number[] {
  const chain: number[] = [];
  let parent = parents[at];
  while (parent !== undefined) {
    chain.push(parent);
    parent = parents[parent];
  }
  return chain;
}

function headChildProblem(
  tags: readonly Tag[],
  parents: readonly (number | undefined)[],
  head: number,
  policy: number,
): string | undefined {
  for (let at = head + 1; at < policy; at += 1) {
    const tag = tags[at];
    if (tag === undefined || parents[at] !== head) {
      continue;
    }
    if (tag.kind === "text") {
      return `the Content-Security-Policy meta comes after text in head; browsers end the head at text, so remove the text and move the tag ${PLACE}`;
    }
    if (tag.kind === "open" && !isCharsetOrViewport(tag)) {
      return `the Content-Security-Policy meta comes after <${tag.name}> in head; move it ${PLACE}`;
    }
  }
  return undefined;
}

function placementProblem(
  tags: readonly Tag[],
  head: number,
  policy: number,
): string | undefined {
  const parents = parentsOf(tags);
  const outer = ancestorsOf(parents, head)
    .map((at) => tags[at]?.name ?? "")
    .filter((name) => name !== "html");
  const [enclosing] = outer;
  if (enclosing !== undefined) {
    return `the head sits inside <${enclosing}>, so browsers ignore the Content-Security-Policy meta; make the head a child of html and put this tag ${PLACE}`;
  }
  if (tags.slice(0, head).some((tag) => tag.kind === "text")) {
    return `text comes before the head, so browsers start the body there and ignore the head; remove the text and put the Content-Security-Policy meta in head ${PLACE}`;
  }
  const chain = ancestorsOf(parents, policy);
  if (!chain.includes(head)) {
    return `the Content-Security-Policy meta is outside head, where browsers ignore it; move it into head ${PLACE}`;
  }
  const [parent = -1] = chain;
  if (parent !== head) {
    const name = tags[parent]?.name ?? "";
    return `the Content-Security-Policy meta is inside <${name}>, not a child of head, where browsers ignore it; move it into head ${PLACE}`;
  }
  return headChildProblem(tags, parents, head, policy);
}

export function policyProblems(html: string): string[] {
  const tags = tagsIn(html);
  const head = tags.findIndex(
    (tag) => tag.kind === "open" && tag.name === "head",
  );
  if (head === -1) {
    return [
      `the page has no head element; add a head, and in it this exact tag ${PLACE}: ${PAGE_CSP_TAG}`,
    ];
  }
  const policies = tags.flatMap((tag, at) =>
    tag.kind === "open" && isExactPolicy(tag) ? [at] : [],
  );
  if (policies.length === 0) {
    return [
      `the page has no Content-Security-Policy meta; add this exact tag to its head ${PLACE}: ${PAGE_CSP_TAG}`,
    ];
  }
  if (policies.length > 1) {
    return [
      `the page has ${policies.length} Content-Security-Policy metas; keep exactly one, in head ${PLACE}: ${PAGE_CSP_TAG}`,
    ];
  }
  const [policy = -1] = policies;
  const problem = placementProblem(tags, head, policy);
  return problem === undefined ? [] : [problem];
}
