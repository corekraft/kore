import {
  PAGE_CSP,
  PAGE_CSP_HTTP_EQUIV,
  PAGE_CSP_TAG,
} from "./page-allow-list.js";
import { type Element, elementsIn } from "./page-parse.js";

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

export function policyProblems(html: string): string[] {
  const count = elementsIn(html).filter(isExactPolicy).length;
  if (count === 1) {
    return [];
  }
  if (count === 0) {
    return [
      `the page has no Content-Security-Policy meta; add this exact tag to its head: ${PAGE_CSP_TAG}`,
    ];
  }
  return [
    `the page has ${count} Content-Security-Policy metas; keep exactly one: ${PAGE_CSP_TAG}`,
  ];
}
