import type { PageState } from "../decision/index.js";
import type { OwnerLabelledItem } from "./flow-scorecard-owner-items.js";

export interface PagelessItem {
  readonly number: number;
  readonly label: string;
}

export type PagelessRead =
  { readonly items: readonly PagelessItem[] } | { readonly error: string };

export async function pagelessOf(
  labelled: () => Promise<OwnerLabelledItem[] | { readonly error: string }>,
  pageOf: (issue: number) => Promise<PageState>,
): Promise<PagelessRead> {
  const listed = await labelled();
  if (!Array.isArray(listed)) {
    return listed;
  }
  const items: PagelessItem[] = [];
  for (const item of listed) {
    const page = await pageOf(item.number);
    if (page.state !== "current") {
      items.push({ number: item.number, label: item.label });
    }
  }
  return { items: items.sort((a, b) => a.number - b.number) };
}
