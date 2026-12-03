import type { FlowReport, Stretch } from "../flow/index.js";

function stretchLine(stretch: Stretch): string {
  const model = stretch.model ?? "no model";
  const prompt = stretch.largestPrompt ?? "none";
  const reason = stretch.reason === undefined ? "" : ` (${stretch.reason})`;
  return `  ${stretch.session} ${model}, largest prompt ${prompt}: ${stretch.label}${reason}`;
}

export function setupLines(setups: FlowReport["mainSessionSetups"]): string[] {
  if (setups.status === "insufficient") {
    return [`Main-session setups: insufficient, ${setups.reason}`];
  }
  const cap = setups.compactionCap ?? "not set";
  return [
    `Main-session setups (compaction cap ${cap}):`,
    ...setups.stretches.map(stretchLine),
  ];
}
