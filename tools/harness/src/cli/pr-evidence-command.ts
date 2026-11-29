import {
  denyRules,
  findInventory,
  GuardrailError,
  modeOf,
  type Inventory,
} from "../guardrail/index.js";
import {
  reachesCluster,
  writeEvidence,
  type EvidenceResult,
} from "../evidence/index.js";
import {
  evaluate,
  hostFacts,
  terminalRoleFacts,
  type GuardContext,
} from "../hook/index.js";
import { JudgeError } from "../judge/index.js";
import type {
  CliDeps,
  Command,
  CommandContext,
  CommandHelp,
} from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

const USAGE =
  "Run `harness pr evidence <pr> --run <command>... [--json]`, once per command.";

/**
 * The context the guard reads for a Bash call run in the root, built as the hook builds it: an
 * unreadable inventory enforces every rule, so a refusal is never read as a pass.
 */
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

/**
 * Why each command is refused, by its place in the list: it reaches a cluster, or the guard
 * would block it as a Bash call. The guard is consulted only for a command that reaches no
 * cluster, and a command's text is never echoed in a refusal.
 */
async function refusalsOf(
  commands: readonly string[],
  deps: CliDeps,
  root: string,
): Promise<string[]> {
  let context: GuardContext | undefined;
  const reasons: string[] = [];
  for (const [index, command] of commands.entries()) {
    const at = `command ${index + 1}`;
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

/**
 * Runs each named command in a clean checkout of pull request `pr`'s head, then writes the Run
 * part of its Evidence section (ADR 0195), and returns the head and each run. Refuses before
 * anything runs when there is no command, or a command reaches a cluster or the guard would block
 * it. Prints nothing: each caller reports the result, so `pr open` can reuse it.
 */
export async function writeEvidenceFor(
  context: CommandContext,
  pr: number,
  commands: readonly string[],
): Promise<EvidenceResult> {
  const { deps } = context;
  if (commands.length === 0) {
    throw new JudgeError(`Missing --run. ${USAGE}`);
  }
  const root = await deps.root();
  const reasons = await refusalsOf(commands, deps, root);
  if (reasons.length > 0) {
    throw new JudgeError(
      `harness pr evidence refuses to run ${commands.length} command(s), so none ran: ${reasons.join("; ")}. Remove or change those commands, then rerun.`,
    );
  }
  return writeEvidence(deps.runner, {
    pr,
    repo: await repoOf(context),
    root,
    commands,
    sign: (body) => signedBody(deps.env, "pr evidence", withoutSender(body)),
  });
}

/** Runs the named commands at the head of the PR and reports each run; a failing run exits 1. */
export async function prEvidenceRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const result = await writeEvidenceFor(
      context,
      pr,
      context.lists?.["run"] ?? [],
    );
    const failures = result.runs.filter((run) => run.code !== 0).length;
    deps.stdout(
      json
        ? `${JSON.stringify({
            pr,
            head: result.head,
            runs: result.runs.map((run) => ({
              command: run.command,
              exit: run.code,
            })),
          })}\n`
        : `Evidence written to PR #${pr} for head ${result.head.slice(0, 12)}: ${result.runs.length} run(s), ${failures} failed.\n`,
    );
    return failures === 0 ? 0 : 1;
  } catch (error) {
    return failed(context, error);
  }
}

const evidenceHelp: CommandHelp = {
  purpose:
    "Runs each named command in a clean checkout of a pull request's head commit, then writes the Run part of the PR body's Evidence section: each command's exit code and its output, cut to its last 60 lines with the full output collapsed when it fits. The Diagram and Proof parts are written as skip lines for now. Then it posts the kore/evidence commit status on the head commit, carrying a digest of the section, so a later edit or push is detectable: success when every command exits 0, failure otherwise.",
  when: "When a pull request's head is pushed and its change should show what it does, before the judge reads it.",
  whenNot:
    "When the PR's checks are needed: use pr checks. A command that reaches a cluster, such as kubectl, helm or kore local, is refused, because evidence runs locally and never on a cluster.",
  flags: {
    run: "One command to run in the clean checkout of the head, as a shell line. Repeatable: the commands run in the order given. Required.",
  },
  operand: "The pull request number, such as 2192.",
  examples: [
    {
      command:
        "harness pr evidence 2192 --run 'npx vitest run src/evidence/cluster.spec.ts'",
      shows:
        "the PR body gains one Evidence section with the spec run's exit code and its output, the head commit it ran at, and the Diagram and Proof skip lines",
    },
    {
      command:
        "harness pr evidence 2192 --run 'npm ci' --run 'npx vitest run src/evidence'",
      shows:
        "two runs in order, each with its exit code and output, under one Evidence section that a rerun replaces",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the section is posted and every command exited 0",
    },
    {
      code: 1,
      meaning:
        "refused before anything ran: no --run, a command that reaches a cluster or that the guard would block, a PR that cannot be read or has no Safety pattern line, or a head that cannot be checked out. Refused before posting: a secret the scan finds, a scanner that cannot run, a body over GitHub's limit, or a gh edit that fails. A status post that fails after the body is written exits 1 and names the rerun. A command that exited non-zero is still posted, with a failure status, and the run exits 1.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "checks the PR's head out as a detached checkout under .kore/evidence, runs each command there, removes the checkout, replaces the body's Evidence section through gh, and posts the kore/evidence commit status on the head through gh api; a refusal changes nothing",
  },
  seeAlso: ["pr open", "pr check", "pr checks"],
};

export const prEvidenceCommand: Command = {
  summary:
    "Runs named commands at a pull request's head in a clean checkout and writes their output into the PR's Evidence section.",
  operand: "pr",
  options: { run: "list" },
  help: evidenceHelp,
  run: prEvidenceRun,
};
