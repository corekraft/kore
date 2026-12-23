import { secretLines } from "../evidence/index.js";
import type { Runner } from "../runtime/index.js";
import { HoldingError, refusal } from "./manifest.js";

export interface Scanned {
  where: string;
  text: string;
}

const KEY_PREFIX = ["sk", "ant", ""].join("-");
const CLAUDE_CREDENTIAL = new RegExp(
  [
    `${KEY_PREFIX}[A-Za-z0-9_-]{20,}`,
    String.raw`claudeAiOauth\\?"\s*:\s*\{`,
    String.raw`(?<=(?:accessToken|refreshToken)\\?"\s{0,8}:\s{0,8}\\?")[^"\\\s]{20,}`,
  ].join("|"),
);

async function detectorsOf(
  runner: Runner,
  root: string,
  { where, text }: Scanned,
): Promise<string[]> {
  try {
    const found = await secretLines(where, text, runner, root);
    return found.map(({ detector }) => detector);
  } catch (error) {
    throw new HoldingError((error as Error).message);
  }
}

export async function secretIn(
  runner: Runner,
  root: string,
  texts: Scanned[],
): Promise<string | undefined> {
  for (const scanned of texts) {
    const [detector] = [
      ...(CLAUDE_CREDENTIAL.test(scanned.text) ? ["Claude credential"] : []),
      ...(await detectorsOf(runner, root, scanned)),
    ];
    if (detector !== undefined) {
      return `${scanned.where} holds a secret the scan flags (${detector}). The value is not shown.`;
    }
  }
  return undefined;
}

export async function requireClean(
  runner: Runner,
  root: string,
  texts: Scanned[],
): Promise<void> {
  const found = await secretIn(runner, root, texts);
  if (found !== undefined) {
    throw refusal(found);
  }
}
