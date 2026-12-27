import { expect } from "vitest";
import type { FakeDeps } from "./deps-support.js";

export const PULLS_PATH = "repos/{owner}/{repo}/pulls?state=open&per_page=100";

export const numbersIn = (body: string): number[] =>
  body
    .split("#")
    .slice(1)
    .map((part) => Number.parseInt(part, 10))
    .filter((number) => !Number.isNaN(number));

export function graphqlOf(
  issues: Record<number, { state: string; labels: string[] } | null>,
  errors?: readonly { type: string; message: string }[],
): string {
  const repository = Object.fromEntries(
    Object.entries(issues).map(([number, issue]) => [
      `i${number}`,
      issue === null
        ? null
        : {
            number: Number(number),
            state: issue.state,
            labels: { nodes: issue.labels.map((name) => ({ name })) },
          },
    ]),
  );
  return JSON.stringify(
    errors === undefined
      ? { data: { repository } }
      : { data: { repository }, errors },
  );
}

export const TICKET_ONLY = graphqlOf({
  4: { state: "OPEN", labels: ["product-factory"] },
});

export interface GhAnswers {
  readonly pulls?: string;
  readonly pullsCode?: number;
  readonly graphql?: string;
  readonly graphqlCode?: number;
}

export function answerGh(deps: FakeDeps, answers: GhAnswers = {}): void {
  deps.runner.run.mockImplementation(
    (_cmd: string, args: readonly string[]) => {
      if (args[0] === "api" && args[1] === "graphql") {
        return Promise.resolve({
          code: answers.graphqlCode ?? 0,
          stdout: answers.graphql ?? TICKET_ONLY,
          stderr: "",
        });
      }
      if (args[0] === "api" && args[1] === PULLS_PATH) {
        return Promise.resolve({
          code: answers.pullsCode ?? 0,
          stdout: answers.pulls ?? "[[]]",
          stderr: answers.pullsCode === undefined ? "" : "rate limited",
        });
      }
      expect.fail(`unexpected gh call: ${args.join(" ")}`);
    },
  );
}
