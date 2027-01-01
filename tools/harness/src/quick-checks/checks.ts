import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";

export type ChecksContext = Pick<CommandContext, "deps" | "options">;

export interface Checkout {
  root: string;
  head: string | undefined;
}

export const OUTPUT_TAIL = 1500;
export const MISE_SPAWN_FAILURE = "spawn mise";

const TOOLS_STATIC_PATH =
  /^(tools\/(kore|harness)\/|\.mise\.toml$|\.github\/workflows\/check\.yml$)/;
const HOOKS_STATIC_PATH =
  /^(skills\/|\.claude\/|\.codex\/|\.github\/workflows\/|tools\/harness\/src\/|\.mise\.toml$)/;
const POLICY_STATIC_PATH =
  /^(infra\/policies\/|infra\/charts\/image-policy\/|infra\/charts\/service-observability\/|infra\/observability\/config\/|\.mise\.toml$|\.github\/workflows\/check\.yml$)/;
const TOFU_STATIC_PATH = /^(infra\/tofu\/|\.github\/workflows\/check\.yml$)/;
const KNOWLEDGE_BASE_PATH = /^(docs\/|skills\/|\.claude\/)/;
const DOCS_ONLY_EXCLUDED =
  /^(\.claude|\.github|skills|tools|apps|infra|\.codex)\//;
const KB_FINDING = /^kb-check: ([0-9]+) findings?$/gm;
const KB_SKILL_AUDIT_FAILED = /^kb-check: skill audit failed/m;
const KB_GITHUB_RATE_LIMIT =
  /^capability status could not read its evidence: gh api graphql for the capability items was refused: (gh: )?(API rate limit|HTTP 403: You have exceeded a secondary rate limit|HTTP 429: Too Many Requests)/m;

interface CheckStep {
  when: RegExp;
  onDocsOnly: boolean;
  command: string;
  args: string[];
}

const STATIC_CHECKS: readonly CheckStep[] = [
  {
    when: TOOLS_STATIC_PATH,
    onDocsOnly: true,
    command: "npm",
    args: ["--prefix", "tools/kore", "run", "check"],
  },
  {
    when: TOOLS_STATIC_PATH,
    onDocsOnly: true,
    command: "mise",
    args: ["run", "harness-check"],
  },
  {
    when: TOOLS_STATIC_PATH,
    onDocsOnly: true,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "unit-specs", "--package", "tools/kore"],
  },
  {
    when: TOOLS_STATIC_PATH,
    onDocsOnly: true,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "unit-specs", "--package", "tools/harness"],
  },
  {
    when: HOOKS_STATIC_PATH,
    onDocsOnly: false,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "skill-links", "--strict"],
  },
  {
    when: HOOKS_STATIC_PATH,
    onDocsOnly: false,
    command: ".claude/hooks/harness.sh",
    args: ["hook", "workflow-permissions", "--strict"],
  },
  {
    when: HOOKS_STATIC_PATH,
    onDocsOnly: false,
    command: ".claude/hooks/harness.sh",
    args: ["guardrail", "deny", "--check"],
  },
  {
    when: POLICY_STATIC_PATH,
    onDocsOnly: false,
    command: "mise",
    args: ["run", "test-opa"],
  },
  {
    when: POLICY_STATIC_PATH,
    onDocsOnly: false,
    command: "mise",
    args: ["run", "test-gatekeeper"],
  },
  {
    when: POLICY_STATIC_PATH,
    onDocsOnly: false,
    command: "mise",
    args: ["run", "test-promtool"],
  },
  {
    when: TOFU_STATIC_PATH,
    onDocsOnly: false,
    command: "mise",
    args: ["run", "validate-tofu"],
  },
];

function docsOnly(files: readonly string[]): boolean {
  if (files.length === 0) {
    return false;
  }
  return files.every((name) => {
    if (name.startsWith("docs/")) {
      return true;
    }
    if (name === "AGENTS.md" || DOCS_ONLY_EXCLUDED.test(name)) {
      return false;
    }
    return name.endsWith(".md");
  });
}

function onlyGithubSkipped(output: string): boolean {
  const totals = [...output.matchAll(KB_FINDING)];
  if (totals.length !== 1 || totals[0]?.[1] !== "1") {
    return false;
  }
  if (KB_SKILL_AUDIT_FAILED.test(output)) {
    return false;
  }
  return KB_GITHUB_RATE_LIMIT.test(output);
}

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

function stepFailure(
  at: Checkout,
  step: Pick<CheckStep, "command" | "args">,
  done: { code: number; stdout: string; stderr: string },
): JudgeError {
  const command = [step.command, ...step.args].join(" ");
  const output =
    `${done.stdout}${done.stderr}`.trim().slice(-OUTPUT_TAIL) || "no output";
  if (done.code === 127 && done.stderr.includes(MISE_SPAWN_FAILURE)) {
    return new JudgeError(
      `mise could not start, so ${quoted(command)} did not run: ${output}. ${inCheckout(at, `install mise, then rerun ${rerunOf(at.head)}.`)}`,
    );
  }
  if (done.code === 127) {
    return new JudgeError(
      `${quoted(command)} exited 127, because a command it runs was not found: ${output}. ${inCheckout(at, `install the command that the output names, then rerun ${rerunOf(at.head)}.`)}`,
    );
  }
  return new JudgeError(
    `${quoted(command)} failed, with this output: ${output}. ${inCheckout(at, `fix the step that the output names, commit and push the fix, then rerun ${rerunOf(at.head)}.`)}`,
  );
}

async function checkStepRefusal(
  context: ChecksContext,
  at: Checkout,
  step: Pick<CheckStep, "command" | "args">,
): Promise<void> {
  const done = await context.deps.runner.run(step.command, step.args, {
    cwd: at.root,
  });
  if (done.code !== 0) {
    throw stepFailure(at, step, done);
  }
}

export async function staticRefusals(
  context: ChecksContext,
  at: Checkout,
  files: readonly string[],
): Promise<void> {
  const runsOnDocsOnly = docsOnly(files);
  for (const step of STATIC_CHECKS) {
    if (
      (runsOnDocsOnly && step.onDocsOnly) ||
      files.some((name) => step.when.test(name))
    ) {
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
  const step = {
    command: "mise",
    args: ["run", "kb-check", "--", "--strict"],
  };
  const done = await context.deps.runner.run(step.command, step.args, {
    cwd: at.root,
  });
  if (done.code === 0) {
    return;
  }
  const output = `${done.stdout}${done.stderr}`.trim();
  if (onlyGithubSkipped(output)) {
    const command = [step.command, ...step.args].join(" ");
    throw new JudgeError(
      `${quoted(command)} could not read the GitHub issue state because GitHub rate-limited it: ${output.slice(-OUTPUT_TAIL) || "no output"}. Every part that reads only the checkout ran and passed. ${inCheckout(at, `wait for the GitHub rate limit to reset, then rerun ${rerunOf(at.head)}.`)}`,
    );
  }
  throw stepFailure(at, step, done);
}
