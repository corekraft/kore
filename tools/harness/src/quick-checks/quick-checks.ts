import {
  activationOn,
  auditDeclaration,
  JudgeError,
  patternNoneOn,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";

export type ChecksContext = Pick<CommandContext, "deps" | "options">;

const PRETTIER = "tools/kore/node_modules/.bin/prettier";
const HOOK_FORMATTED =
  /^tools\/(kore\/src\/.*|harness\/(src|tests)\/.*)\.ts$|^tools\/(kore|harness)\/(package\.json|tsconfig\.json|\.oxlintrc\.json|\.prettierrc\.json|vitest\.config\.ts)$|^tools\/kore\/(commitlint|lint-staged)\.config\.js$/;
const COMMANDS_FILE = "tools/kore/src/cli/commands.ts";
const README_COMMANDS_SPEC = "tools/kore/src/cli/readme-commands.spec.ts";
const MISSING_COMMAND = "is missing from the README Commands section";
const SPEC = /\.spec\.ts$/;
const LIVE_SPEC = /\.live\.spec\.ts$/;
const OUTPUT_TAIL = 1500;
const WORKTREE_PREFIX = "worktree ";

function baseOf({ options }: ChecksContext): string {
  const base = options["base"];
  return typeof base === "string" ? base : "main";
}

function worktreeHolding(
  porcelain: string,
  branch: string,
): string | undefined {
  for (const block of porcelain.split("\n\n")) {
    const lines = block.split("\n");
    const line = lines.find((text) => text.startsWith(WORKTREE_PREFIX));
    if (line !== undefined && lines.includes(`branch refs/heads/${branch}`)) {
      return line.slice(WORKTREE_PREFIX.length);
    }
  }
  return undefined;
}

async function checkoutOf(context: ChecksContext): Promise<string> {
  const { deps, options } = context;
  const head = options["head"];
  if (typeof head !== "string") {
    return deps.root();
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
      `git could not list the worktrees: ${done.stderr.trim()}. Run \`git worktree list\` in this checkout, then rerun \`harness pr open\`.`,
    );
  }
  const holder = worktreeHolding(done.stdout, head);
  if (holder === undefined) {
    throw new JudgeError(
      `No checkout holds branch \`${head}\`, so the quick checks cannot read it. Check it out with \`git worktree add <dir> ${head}\`, then rerun \`harness pr open --head ${head}\`.`,
    );
  }
  return holder;
}

async function changedFiles(
  context: ChecksContext,
  root: string,
): Promise<string[]> {
  const { deps } = context;
  const base = baseOf(context);
  const done = await deps.runner.run(
    "git",
    ["diff", "--name-only", "--diff-filter=d", `origin/${base}...HEAD`],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `git could not list the changed files: ${done.stderr.trim()}. Fetch origin/${base}, then rerun \`harness pr open\`.`,
    );
  }
  return done.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

async function declarationRefusal(
  context: ChecksContext,
  body: string,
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
      `PR body declaration: ${audit.reason} Fix the body, then rerun \`harness pr open\`.`,
    );
  }
}

async function formatRefusals(
  context: ChecksContext,
  root: string,
  files: readonly string[],
): Promise<void> {
  const { deps } = context;
  const checked = files.filter((name) => HOOK_FORMATTED.test(name));
  for (const file of checked) {
    const done = await deps.runner.run(PRETTIER, ["--check", file], {
      cwd: root,
    });
    if (done.code === 127) {
      throw new JudgeError(
        `the pinned prettier at ${PRETTIER} could not start, so no file was checked. Run \`npm --prefix tools/kore ci\` to install its dependencies, then rerun \`harness pr open\`.`,
      );
    }
    if (done.code === 1) {
      throw new JudgeError(
        `${file} fails the format check. Run \`mise run format ${file}\`, commit and push the fix, then rerun \`harness pr open\`.`,
      );
    }
    if (done.code !== 0) {
      throw new JudgeError(
        `the format check could not read ${file}: ${done.stderr.trim()}. Fix the file, then rerun \`harness pr open\`.`,
      );
    }
  }
}

async function readmeRefusal(
  context: ChecksContext,
  root: string,
  files: readonly string[],
): Promise<void> {
  if (!files.includes(COMMANDS_FILE)) {
    return;
  }
  const { deps } = context;
  const done = await deps.runner.run(
    "mise",
    ["run", "test-related", README_COMMANDS_SPEC],
    { cwd: root },
  );
  if (done.code === 0) {
    return;
  }
  const output = `${done.stdout}${done.stderr}`.trim();
  if (output.includes(MISSING_COMMAND)) {
    throw new JudgeError(
      `The README Commands section does not name every kore command: ${output}. Name each missing \`kore <name>\` in the README.md Commands section, commit and push the fix, then rerun \`harness pr open\`.`,
    );
  }
  throw new JudgeError(
    `The README check could not run: ${output}. Fix the failure it names, then rerun \`harness pr open\`.`,
  );
}

async function testRefusal(
  context: ChecksContext,
  root: string,
  files: readonly string[],
): Promise<void> {
  const specs = files.filter(
    (name) => SPEC.test(name) && !LIVE_SPEC.test(name),
  );
  if (specs.length === 0) {
    return;
  }
  const { deps } = context;
  const done = await deps.runner.run(
    "mise",
    ["run", "test-related", ...specs],
    {
      cwd: root,
    },
  );
  if (done.code === 0) {
    return;
  }
  const output = `${done.stdout}${done.stderr}`.trim().slice(-OUTPUT_TAIL);
  if (done.code === 127) {
    throw new JudgeError(
      `mise could not start, so the tests of ${specs.join(", ")} did not run: ${output}. Install mise, then rerun \`harness pr open\`.`,
    );
  }
  throw new JudgeError(
    `The tests of ${specs.join(", ")} fail: ${output}. Fix the failing test, commit and push the fix, then rerun \`harness pr open\`.`,
  );
}

export async function runQuickChecks(
  context: ChecksContext,
  body: string | undefined,
): Promise<void> {
  const root = await checkoutOf(context);
  if (body !== undefined) {
    await declarationRefusal(context, body);
  }
  const files = await changedFiles(context, root);
  await formatRefusals(context, root, files);
  await readmeRefusal(context, root, files);
  await testRefusal(context, root, files);
}
