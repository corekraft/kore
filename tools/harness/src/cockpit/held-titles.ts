import type { Outcome } from "./publish.js";

export interface Refused {
  pointer: string;
  rule: string;
}

export function titlesHeldOf(
  refused: readonly Refused[],
  titlePointer: RegExp,
  urlOf: (index: number) => string,
) {
  const rules = new Map<number, string[]>();
  const others: Refused[] = [];
  for (const each of refused) {
    const index = titlePointer.exec(each.pointer)?.[1];
    if (index === undefined) {
      others.push(each);
    } else {
      const found = rules.get(Number(index)) ?? [];
      rules.set(Number(index), [...found, each.rule]);
    }
  }
  const texts = new Map<number, string>();
  const notices: string[] = [];
  for (const [index, broken] of rules) {
    const url = urlOf(index);
    const text = `#${url.slice(url.lastIndexOf("/") + 1)}: title not shown`;
    texts.set(index, text);
    notices.push(
      `The title of ${url} breaks the ${broken.join(" and the ")} rule. The record holds \`${text}\` in its place. Change that title to show it.\n`,
    );
  }
  return { texts, notices, others };
}

export function withNotices(
  outcome: Outcome,
  notices: readonly string[],
): Outcome {
  return notices.length === 0
    ? outcome
    : { ...outcome, stderr: [...notices, ...(outcome.stderr ?? [])] };
}
