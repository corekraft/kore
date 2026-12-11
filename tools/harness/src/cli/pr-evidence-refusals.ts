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
import type { CliDeps, Runner } from "../runtime/index.js";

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

const isOneWord = (value: string): boolean => !/\s/.test(value);

async function isUnexecutableFile(
  runner: Runner,
  path: string,
  root: string,
): Promise<boolean> {
  const regular = await runner.run("test", ["-f", path], { cwd: root });
  if (regular.code !== 0) {
    return false;
  }
  const executable = await runner.run("test", ["-x", path], { cwd: root });
  return executable.code !== 0;
}

const PACKAGES = ["tools/harness", "tools/kore"] as const;

const OTHER_FILE_ADVICE =
  "Give the command that runs this test: a shell line that runs the file, not its bare path.";

function adviceFor(path: string): string {
  const pkg = PACKAGES.find((name) => path.startsWith(`${name}/`));
  if (
    pkg === undefined ||
    !path.endsWith(".spec.ts") ||
    path.endsWith(".live.spec.ts")
  ) {
    return OTHER_FILE_ADVICE;
  }
  const inPackage = path.slice(pkg.length + 1);
  return inPackage.startsWith("integration/")
    ? `Give a command that runs it, such as npm --prefix ${pkg} run test:integration -- ${inPackage}.`
    : `Give a command that runs it, such as mise run test-related ${path}.`;
}

export async function testFileRefusalsOf(
  tests: readonly string[],
  runner: Runner,
  root: string,
): Promise<string[]> {
  const reasons: string[] = [];
  for (const [index, test] of tests.entries()) {
    if (isOneWord(test) && (await isUnexecutableFile(runner, test, root))) {
      reasons.push(
        `test ${index + 1} is the file ${test}, which is not executable, so it cannot run as a test. ${adviceFor(test)}`,
      );
    }
  }
  return reasons;
}
