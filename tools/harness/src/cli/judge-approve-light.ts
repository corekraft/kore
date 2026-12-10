import { JudgeError, type Report } from "../judge/index.js";
import { MODEL_VARIABLE } from "../sender/index.js";

const SPAWN =
  "harness session spawn --role judge --name <name> --model claude-sonnet-5-5 --brief-file <file>";
const SONNET = /sonnet/i;

function runningOf(model: string): string {
  return model === ""
    ? `${MODEL_VARIABLE} is not set, so this pane's model is unknown`
    : `this pane runs on ${model} (${MODEL_VARIABLE})`;
}

export function assertLightJudge(
  report: Report,
  env: Readonly<Record<string, string | undefined>>,
  pr: number,
): void {
  if (report.light !== true) {
    return;
  }
  const model = env[MODEL_VARIABLE] ?? "";
  if (SONNET.test(model)) {
    return;
  }
  throw new JudgeError(
    `PR #${pr} is a light pull request, and only a judge on Sonnet may approve one, but ${runningOf(model)}. Spawn the judge on Sonnet with \`${SPAWN}\`, then rerun \`harness judge approve ${pr}\` from that session.`,
  );
}
