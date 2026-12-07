import { PAGES_BASE } from "./page-publish.js";

export type PageState =
  | { readonly state: "current" | "missing" | "stale" }
  | { readonly state: "unknown"; readonly cause: string };

export type PageStateOf = (issue: number) => Promise<PageState>;

export interface PageCheck {
  readonly issue: number;
  readonly page: PageState;
}

export const pageLinkOf = (issue: number): string =>
  `${PAGES_BASE}/${issue}.html`;

export const pageLabelOf = (page: PageState, command: string): string =>
  `${page.state} ${command}`;

export function pageFixOf(issue: number, page: PageState): string {
  switch (page.state) {
    case "stale":
      return `update the page so it matches the question as it now reads, then run \`harness decision page publish\` for #${issue}`;
    case "unknown":
      return "fix the read named in the cause";
    default:
      return `run \`harness decision page publish\` for #${issue}`;
  }
}

export function pageRefusalOf(issue: number, page: PageState): string {
  const reason =
    page.state === "unknown"
      ? `its state cannot be read: ${page.cause.replace(/\.$/, "")}`
      : `its state is ${page.state}`;
  return `The decision page for #${issue} is not current (${reason}), so the question is not posted and no label is added. To fix it, ${pageFixOf(issue, page)}, then rerun \`harness decision ask\`.`;
}

export function pageWarning(
  issue: number,
  page: PageState,
  command: string,
): string | undefined {
  if (page.state === "current") {
    return undefined;
  }
  const reason =
    page.state === "unknown" ? ` because ${page.cause.replace(/\.$/, "")}` : "";
  return `Warning: the decision page for #${issue} is ${page.state} (${command})${reason}. To fix it, ${pageFixOf(issue, page)}.`;
}
