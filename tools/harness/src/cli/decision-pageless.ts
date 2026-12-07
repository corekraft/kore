import type { PageCheck, PageState } from "../decision/index.js";
import type { OwnerLabelledItem } from "./flow-scorecard-owner-items.js";

export interface PagelessItem {
  readonly number: number;
  readonly label?: string;
  readonly incomplete?: true;
}

export interface UnknownPageItem {
  readonly number: number;
  readonly cause: string;
}

export interface RunPages {
  readonly checks: readonly PageCheck[];
  readonly withheld: readonly number[];
  readonly incomplete: readonly number[];
}

export type PagelessRead =
  | {
      readonly items: readonly PagelessItem[];
      readonly unknown: readonly UnknownPageItem[];
    }
  | { readonly error: string };

export async function pagelessOf(
  labelled: () => Promise<OwnerLabelledItem[] | { readonly error: string }>,
  pageOf: (issue: number) => Promise<PageState>,
  run: RunPages,
): Promise<PagelessRead> {
  const listed = await labelled();
  if (!Array.isArray(listed)) {
    return listed;
  }
  const labels = new Map(listed.map((item) => [item.number, item.label]));
  const read = new Map(run.checks.map(({ issue, page }) => [issue, page]));
  const withheld = new Set(run.withheld);
  for (const number of labels.keys()) {
    if (!withheld.has(number) && !read.has(number)) {
      read.set(number, await pageOf(number));
    }
  }
  const pageless = [...labels.keys()].filter((number) => {
    const state = read.get(number)?.state;
    return state === "missing" || state === "stale";
  });
  const incomplete = new Set(run.incomplete);
  const items = [...new Set([...withheld, ...pageless])]
    .sort((a, b) => a - b)
    .map((number): PagelessItem => {
      const label = labels.get(number);
      return {
        number,
        ...(label === undefined ? {} : { label }),
        ...(incomplete.has(number) ? { incomplete: true as const } : {}),
      };
    });
  const unknown = [...read]
    .flatMap(([number, page]) =>
      page.state === "unknown" ? [{ number, cause: page.cause }] : [],
    )
    .sort((a, b) => a.number - b.number);
  return { items, unknown };
}
