import {
  activationOn,
  auditDeclaration,
  JudgeError,
  patternNoneOn,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";

export type ChecksContext = Pick<CommandContext, "deps" | "options">;

interface Checkout {
  root: string;
  head: string | undefined;
}

interface Holding {
  holder?: string;
  stale?: string;
}

const PRETTIER = "tools/kore/node_modules/.bin/prettier";
const HOOK_FORMATTED =
  /^tools\/(kore\/src\/.*|harness\/(src|tests)\/.*)\.ts$|^tools\/(kore|harness)\/(package\.json|tsconfig\.json|\.oxlintrc\.json|\.prettierrc\.json|vitest\.config\.ts)$|^tools\/kore\/(commitlint|lint-staged)\.config\.js$/;
const COMMANDS_FILE = "tools/kore/src/cli/commands.ts";
const README_COMMANDS_SPEC = "tools/kore/src/cli/readme-commands.spec.ts";
const MISSING_COMMAND = "is missing from the README Commands section";
const UNIT_SPEC = /^tools\/(harness\/(src|tests)|kore\/src)\/.*\.spec\.ts$/;
const LIVE_SPEC = /\.live\.spec\.ts$/;
const OUTPUT_TAIL = 1500;
const WORKTREE_PREFIX = "worktree ";
const PRUNABLE_PREFIX = "prunable";
const MISE_SPAWN_FAILURE = "spawn mise";
const RERUN = "harness pr open";

function baseOf({ options }: ChecksContext): string {
  const base = options["base"];
  return typeof base === "string" ? base : "main";
}

function quoted(text: string): string {
  return `\`${text}\``;
}

function rerunOf(head: string | undefined, command: string): string {
  return quoted(head === undefined ? command : `${command} --head ${head}`);
}

function inCheckout(at: Checkout, sentence: string): string {
  if (at.head === undefined) {
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
  }
  return `In ${at.root}, the checkout of ${at.head}, ${sentence}`;
}

function worktreesHolding(porcelain: string, branch: string): Holding {
  const holding: Holding = {};
  for (const block of porcelain.split("\n\n")) {
    const lines = block.split("\n");
    const line = lines.find((text) => text.startsWith(WORKTREE_PREFIX));
    if (line === undefined || !lines.includes(`branch refs/heads/${branch}`)) {
      continue;
    }
    const path = line.slice(WORKTREE_PREFIX.length);
    if (lines.some((text) => text.startsWith(PRUNABLE_PREFIX))) {
      holding.stale ??= path;
    } else {
      return { holder: path };
    }
  }
  return holding;
}

async function checkoutOf(
  { deps, options }: ChecksContext,
  command: string,
): Promise<Checkout> {
  const head = options["head"];
  if (typeof head !== "string") {
    return { root: await deps.root(), head: undefined };
  }
  const done = await deps.runner.run(
    "git",
    ["worktree", "list", "--porcelain"],
    {
      cwd: await deps.root(),
    },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `git could not list the worktrees: ${done.stderr.trim()}. Run ${quoted("git worktree list")} in this checkout, then rerun ${rerunOf(head, command)}.`,
    );
  }
  const holding = worktreesHolding(done.stdout, head);
  if (holding.holder !== undefined) {
    return { root: holding.holder, head };
  }
  if (holding.stale !== undefined) {
    throw new JudgeError(
      `The worktree at ${holding.stale} lists branch ${quoted(head)}, but it is prunable, so no checkout holds the branch. Run ${quoted(`git worktree remove ${holding.stale}`)} to drop that one stale entry, then ${quoted(`git worktree add <dir> ${head}`)} to check the branch out, then rerun ${rerunOf(head, command)}.`,
    );
  }
  throw new JudgeError(
    `No checkout holds branch ${quoted(head)}, so the quick checks cannot read it. Check it out with ${quoted(`git worktree add <dir> ${head}`)}, then rerun ${rerunOf(head, command)}.`,
  );
}

async function fetchBase(context: ChecksContext, at: Checkout): Promise<void> {
  const { deps } = context;
  const base = baseOf(context);
  const done = await deps.runner.run(
    "git",
    ["fetch", "--quiet", "origin", base],
    { cwd: at.root },
  );
  if (done.code !== 0) {
    deps.stderr(
      `warning: could not fetch origin/${base}: ${done.stderr.trim()}. The quick checks go on with the local copy of origin/${base}.\n`,
    );
  }
}

async function changedFiles(
  context: ChecksContext,
  at: Checkout,
  command: string,
): Promise<string[]> {
  const { deps } = context;
  const base = baseOf(context);
  const done = await deps.runner.run(
    "git",
    ["diff", "--name-only", "--diff-filter=d", `origin/${base}...HEAD`],
    { cwd: at.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `git could not list the changed files: ${done.stderr.trim()}. ${inCheckout(at, `fetch origin/${base}, then rerun ${rerunOf(at.head, command)}.`)}`,
    );
  }
  return done.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

async function declarationRefusal(
  context: ChecksContext,
  at: Checkout,
  body: string,
  command: string,
): Promise<void> {
  const { deps } = context;
  const main = await bundleMainRoot(deps);
  const audit = auditDeclaration(
    body,
    await patternNoneOn(deps.fs, main),
    await activationOn(deps.fs, main),
  );
  if (!audit.ok) {
    throw new JudgeError(
      `PR body declaration: ${audit.reason} Fix the body, then rerun ${rerunOf(at.head, command)}.`,
    );
  }
}

async function formatRefusals(
  context: ChecksContext,
  at: Checkout,
  files: readonly string[],
  command: string,
): Promise<void> {
  const { deps } = context;
  const checked = files.filter((name) => HOOK_FORMATTED.test(name));
  for (const file of checked) {
    const done = await deps.runner.run(PRETTIER, ["--check", file], {
      cwd: at.root,
    });
    if (done.code === 127) {
      throw new JudgeError(
        `the pinned prettier at ${PRETTIER} could not start, so no file was checked. ${inCheckout(at, `run ${quoted("npm --prefix tools/kore ci")} to install its dependencies, then rerun ${rerunOf(at.head, command)}.`)}`,
      );
    }
    if (done.code === 1) {
      throw new JudgeError(
        `${file} fails the format check. ${inCheckout(at, `run ${quoted(`mise run format ${file}`)}, commit and push the fix, then rerun ${rerunOf(at.head, command)}.`)}`,
      );
    }
    if (done.code !== 0) {
      throw new JudgeError(
        `the format check could not read ${file}: ${done.stderr.trim()}. ${inCheckout(at, `fix the file, then rerun ${rerunOf(at.head, command)}.`)}`,
      );
    }
  }
}

async function readmeRefusal(
  context: ChecksContext,
  at: Checkout,
  files: readonly string[],
  command: string,
): Promise<void> {
  if (!files.includes(COMMANDS_FILE)) {
    return;
  }
  const { deps } = context;
  const done = await deps.runner.run(
    "mise",
    ["run", "test-related", README_COMMANDS_SPEC],
    { cwd: at.root },
  );
  if (done.code === 0) {
    return;
  }
  const output = `${done.stdout}${done.stderr}`.trim();
  if (output.includes(MISSING_COMMAND)) {
    throw new JudgeError(
      `The README Commands section does not name every kore command: ${output}. ${inCheckout(at, `name each missing ${quoted("kore <name>")} in the README.md Commands section, commit and push the fix, then rerun ${rerunOf(at.head, command)}.`)}`,
    );
  }
  throw new JudgeError(
    `The README check could not run: ${output}. ${inCheckout(at, `fix the failure it names, then rerun ${rerunOf(at.head, command)}.`)}`,
  );
}

function conflictedFiles(stdout: string): string[] {
  const names: string[] = [];
  for (const line of stdout.split("\n").slice(1)) {
    if (line.trim() === "") {
      break;
    }
    names.push(line.trim());
  }
  return names;
}

async function branchRefusal(
  context: ChecksContext,
  at: Checkout,
  command: string,
): Promise<void> {
  const { deps } = context;
  const base = baseOf(context);
  const done = await deps.runner.run(
    "git",
    ["merge-tree", "--write-tree", "--name-only", `origin/${base}`, "HEAD"],
    { cwd: at.root },
  );
  if (done.code === 0) {
    return;
  }
  if (done.code !== 1) {
    throw new JudgeError(
      `The branch check could not run: git merge-tree exited ${done.code}: ${done.stderr.trim()}. It needs git 2.38 or newer and origin/${base} present. ${inCheckout(at, `run ${quoted("git fetch origin")}, then rerun ${rerunOf(at.head, command)}.`)}`,
    );
  }
  const files = conflictedFiles(done.stdout);
  throw new JudgeError(
    `The branch conflicts with origin/${base} in ${files.join(", ") || "files git did not name"}. ${inCheckout(at, `run ${quoted(`git merge origin/${base}`)}, fix the conflicts in those files, commit and push, then rerun ${rerunOf(at.head, command)}.`)}`,
  );
}

async function testRefusal(
  context: ChecksContext,
  at: Checkout,
  files: readonly string[],
  rerun: string,
): Promise<void> {
  const specs = files.filter(
    (name) => UNIT_SPEC.test(name) && !LIVE_SPEC.test(name),
  );
  if (specs.length === 0) {
    return;
  }
  const { deps } = context;
  const command = `mise run test-related ${specs.join(" ")}`;
  const done = await deps.runner.run(
    "mise",
    ["run", "test-related", ...specs],
    {
      cwd: at.root,
    },
  );
  if (done.code === 0) {
    return;
  }
  const output =
    `${done.stdout}${done.stderr}`.trim().slice(-OUTPUT_TAIL) || "no output";
  if (done.code === 127 && done.stderr.includes(MISE_SPAWN_FAILURE)) {
    throw new JudgeError(
      `mise could not start, so ${quoted(command)} did not run: ${output}. ${inCheckout(at, `install mise, then rerun ${rerunOf(at.head, rerun)}.`)}`,
    );
  }
  if (done.code === 127) {
    throw new JudgeError(
      `${quoted(command)} exited 127, because a command it runs was not found: ${output}. ${inCheckout(at, `run ${quoted("npm ci --prefix tools/harness")} for a harness spec, or ${quoted("npm ci --prefix tools/kore")} for a kore spec, then rerun ${rerunOf(at.head, rerun)}.`)}`,
    );
  }
  throw new JudgeError(
    `${quoted(command)} failed, with this output: ${output}. ${inCheckout(at, `fix the step that the output names (a test, the type check or the lint), commit and push the fix, then rerun ${rerunOf(at.head, rerun)}.`)}`,
  );
}

export async function runQuickChecks(
  context: ChecksContext,
  body: string | undefined,
  rerun = RERUN,
): Promise<void> {
  const at = await checkoutOf(context, rerun);
  await fetchBase(context, at);
  if (body !== undefined) {
    await declarationRefusal(context, at, body, rerun);
  }
  const files = await changedFiles(context, at, rerun);
  await formatRefusals(context, at, files, rerun);
  await readmeRefusal(context, at, files, rerun);
  await branchRefusal(context, at, rerun);
  await testRefusal(context, at, files, rerun);
}
