import {
  denyRules,
  findInventory,
  GuardrailError,
  modeOf,
  type Inventory,
} from "../guardrail/index.js";
import { reachesCluster } from "../evidence/index.js";
import {
  evaluate,
  hostFacts,
  terminalRoleFacts,
  type GuardContext,
} from "../hook/index.js";
import type { CliDeps } from "../runtime/index.js";

async function guardContext(
  deps: CliDeps,
  root: string,
): Promise<GuardContext> {
  const readFile = (path: string) => deps.fs.readFile(path);
  let inventory: Inventory | undefined;
  try {
    inventory = await findInventory(readFile, root);
  } catch (error) {
    if (!(error instanceof GuardrailError)) {
      throw error;
    }
  }
  return {
    ...(await terminalRoleFacts(deps)),
    root,
    cwd: root,
    ...(await hostFacts(deps.env, deps.fs, root)),
    readFile,
    globMatches: (pattern, directory) =>
      deps.fs.hasGlobMatch(directory ?? root, pattern),
    modeOf: (rule) => (inventory ? modeOf(inventory, rule) : "enforce"),
    denyRules: inventory ? denyRules(inventory) : [],
  };
}

export async function refusalsOf(
  commands: readonly string[],
  noun: string,
  deps: CliDeps,
  root: string,
): Promise<string[]> {
  let context: GuardContext | undefined;
  const reasons: string[] = [];
  for (const [index, command] of commands.entries()) {
    const at = `${noun} ${index + 1}`;
    if (reachesCluster(command)) {
      reasons.push(`${at} reaches a cluster`);
      continue;
    }
    context ??= await guardContext(deps, root);
    const verdict = await evaluate(
      { tool_name: "Bash", tool_input: { command } },
      context,
    );
    if (verdict.action === "block") {
      reasons.push(
        `${at} is blocked by the ${verdict.rule} rule: ${verdict.message}`,
      );
    }
  }
  return reasons;
}
