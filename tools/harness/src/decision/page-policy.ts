import { tagsIn } from "./page-parse.js";
import {
  PAGE_START,
  isExactPolicy,
  skeletonProblems,
  startProblem,
} from "./page-start.js";

export function policyProblems(html: string): string[] {
  const tags = tagsIn(html);
  const policies = tags.filter(isExactPolicy);
  if (policies.length === 0) {
    return [
      `the page has no Content-Security-Policy meta; the page must start with ${PAGE_START}`,
    ];
  }
  if (policies.length > 1) {
    return [
      `the page has ${policies.length} Content-Security-Policy metas; keep exactly one, in the start of the page: ${PAGE_START}`,
    ];
  }
  const start = startProblem(tags);
  return [...(start === undefined ? [] : [start]), ...skeletonProblems(tags)];
}
