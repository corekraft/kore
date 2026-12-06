import { networkLoads, policyProblems } from "./page-network.js";
import { missingSections } from "./page-sections.js";

function linksIssue(html: string, issue: string): boolean {
  return html
    .split(`/issues/${issue}`)
    .slice(1)
    .some((rest) => !/^\d/.test(rest));
}

export function checkPage(html: string, issue: string): string[] {
  return [
    ...networkLoads(html),
    ...policyProblems(html),
    ...missingSections(html),
    ...(linksIssue(html, issue)
      ? []
      : [
          `the page does not link its issue #${issue} (no link to .../issues/${issue})`,
        ]),
  ];
}
