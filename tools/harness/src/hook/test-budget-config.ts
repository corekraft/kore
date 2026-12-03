import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BudgetReporter } from "./test-budget-reporter.js";

export function budgetReporters(
  outputFile: string,
  defaults: readonly string[],
  workers: number,
) {
  return [
    ...defaults,
    new BudgetReporter({
      outputFile,
      workers,
      write: (path, text) => {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
      },
      remove: (path) => rmSync(path, { force: true }),
      now: Date.now,
    }),
  ];
}
