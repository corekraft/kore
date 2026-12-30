import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";

export type ChecksContext = Pick<CommandContext, "deps" | "options">;

export interface Checkout {
  root: string;
  head: string | undefined;
}

export const OUTPUT_TAIL = 1500;
export const MISE_SPAWN_FAILURE = "spawn mise";

const KORE_PATH = /^tools\/kore\//;
const HARNESS_PATH = /^tools\/harness\//;
const HOOKS_STATIC_PATH =
  /^(skills\/|\.claude\/|\.codex\/|\.github\/workflows\/|tools\/harness\/src\/|\.mise\.toml$)/;
const POLICY_STATIC_PATH =
  /^(infra\/policies\/|infra\/charts\/image-policy\/|infra\/charts\/service-observability\/|infra\/observability\/config\/|\.mise\.toml$|\.github\/workflows\/check\.yml$)/;
const TOFU_STATIC_PATH = /^(infra\/tofu\/|\.github\/workflows\/check\.yml$)/;
const KNOWLEDGE_BASE_PATH = /^(docs\/|skills\/|\.claude\/)/;

interface CheckStep {
  when: RegExp;
  command: string;
  args: string[];
}

const STATIC_CHECKS: readonly CheckStep[] = [
  {
    when: KORE_PATH,
    command: "npm",
    args: ["--prefix", "tools/kore", "run", "check"],
  },
  {
    when: HARNESS_PATH,
    command: "mise",
    args: ["run", "harness-check"],
  },
  {
    when: KORE_PATH,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "unit-specs", "--package", "tools/kore"],
  },
  {
    when: HARNESS_PATH,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "unit-specs", "--package", "tools/harness"],
  },
  {
    when: HOOKS_STATIC_PATH,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "skill-links", "--strict"],
  },
  {
    when: HOOKS_STATIC_PATH,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "workflow-permissions", "--strict"],
  },
  {
    when: HOOKS_STATIC_PATH,
    command: ".claude/hooks/harness.sh",
    args: ["guardrail", "deny", "--check"],
  },
  { when: POLICY_STATIC_PATH, command: "mise", args: ["run", "test-opa"] },
  {
    when: POLICY_STATIC_PATH,
    command: "mise",
    args: ["run", "test-gatekeeper"],
  },
  {
    when: POLICY_STATIC_PATH,
    command: "mise",
    args: ["run", "test-promtool"],
  },
  {
    when: TOFU_STATIC_PATH,
    command: "mise",
    args: ["run", "validate-tofu"],
  },
];

export function quoted(text: string): string {
  return `\`${text}\``;
}

export function rerunOf(head: string | undefined): string {
  return quoted(
    head === undefined ? "harness pr open" : `harness pr open --head ${head}`,
  );
}

export function inCheckout(at: Checkout, sentence: string): string {
  if (at.head === undefined) {
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
  }
  return `In ${at.root}, the checkout of ${at.head}, ${sentence}`;
}

async function checkStepRefusal(
  context: ChecksContext,
  at: Checkout,
  step: Pick<CheckStep, "command" | "args">,
): Promise<void> {
  const { deps } = context;
  const done = await deps.runner.run(step.command, step.args, {
    cwd: at.root,
  });
  if (done.code === 0) {
    return;
  }
  const command = [step.command, ...step.args].join(" ");
  const output =
    `${done.stdout}${done.stderr}`.trim().slice(-OUTPUT_TAIL) || "no output";
  if (done.code === 127 && done.stderr.includes(MISE_SPAWN_FAILURE)) {
    throw new JudgeError(
      `mise could not start, so ${quoted(command)} did not run: ${output}. ${inCheckout(at, `install mise, then rerun ${rerunOf(at.head)}.`)}`,
    );
  }
  if (done.code === 127) {
    throw new JudgeError(
      `${quoted(command)} exited 127, because a command it runs was not found: ${output}. ${inCheckout(at, `run ${quoted("npm ci --prefix tools/harness")} for a harness check, or ${quoted("npm ci --prefix tools/kore")} for a kore check, then rerun ${rerunOf(at.head)}.`)}`,
    );
  }
  throw new JudgeError(
    `${quoted(command)} failed, with this output: ${output}. ${inCheckout(at, `fix the step that the output names, commit and push the fix, then rerun ${rerunOf(at.head)}.`)}`,
  );
}

export async function staticRefusals(
  context: ChecksContext,
  at: Checkout,
  files: readonly string[],
): Promise<void> {
  for (const step of STATIC_CHECKS) {
    if (files.some((name) => step.when.test(name))) {
      await checkStepRefusal(context, at, step);
    }
  }
}

export async function knowledgeBaseRefusal(
  context: ChecksContext,
  at: Checkout,
  files: readonly string[],
): Promise<void> {
  if (!files.some((name) => KNOWLEDGE_BASE_PATH.test(name))) {
    return;
  }
  await checkStepRefusal(context, at, {
    command: "mise",
    args: ["run", "kb-check", "--", "--strict"],
  });
}
