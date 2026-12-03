import { expect } from "vitest";
import { WRITING_KEYS } from "./flow-report-keys-support.js";

export function expectWritingKeys(report: Record<string, unknown>): void {
  const writing = (report["costWaiting"] as { writing: object }).writing;

  expect(Object.keys(writing)).toEqual(WRITING_KEYS);
}
