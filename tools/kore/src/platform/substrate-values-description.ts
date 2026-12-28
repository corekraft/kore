import { createHash } from "node:crypto";

const valuesPrefix = "kore substrate values sha256:";

export const substrateReleaseNames: ReadonlySet<string> = new Set([
  "kore-agent-substrate",
  "kore-agent-runtime",
]);

export function valuesDescription(text: string): string {
  const digest = createHash("sha256").update(text).digest("hex");
  return `${valuesPrefix}${digest}`;
}

export function isValuesDescription(description: string): boolean {
  return description.startsWith(valuesPrefix);
}
