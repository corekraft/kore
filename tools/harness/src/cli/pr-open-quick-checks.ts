import {
  activationOn,
  auditDeclaration,
  JudgeError,
  patternNoneOn,
} from "../judge/index.js";
import { FlagError } from "../flag/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const QUICK_CHECKS_FLAG = "pr-open-quick-checks";

const PRETTIER = "tools/kore/node_modules/.bin/prettier";
const HOOK_FORMATTED =
  /^tools\/(kore\/src\/.*|harness\/(src|tests)\/.*)\.ts$|^tools\/(kore|harness)\/(package\.json|tsconfig\.json|\.oxlintrc\.json|\.prettierrc\.json|vitest\.config\.ts)$|^tools\/kore\/(commitlint|lint-staged)\.config\.js$/;
const COMMANDS_FILE = "tools/kore/src/cli/commands.ts";
const README_COMMANDS_SPEC = "tools/kore/src/cli/readme-commands.spec.ts";
const MISSING_COMMAND = "is missing from the README Commands section";

function baseOf({ options }: CommandContext): string {
  const base = options["base"];
  return typeof base === "string" ? base : "main";
}

function refuseNamedHead(context: CommandContext): void {
  if (context.options["head"] !== undefined) {
    throw new JudgeError(
      "The quick checks read the current checkout, so they cannot check the branch that --head names. Run `harness pr open` from that branch, without --head, then rerun it.",
    );
  }
}

async function changedFiles(context: CommandContext): Promise<string[]> {
  const { deps } = context;
  const base = baseOf(context);
  const done = await deps.runner.run(
    "git",
    ["diff", "--name-only", "--diff-filter=d", `origin/${base}...HEAD`],
    { cwd: await deps.root() },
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
  context: CommandContext,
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
  context: CommandContext,
  files: readonly string[],
): Promise<void> {
  const { deps } = context;
  const checked = files.filter((name) => HOOK_FORMATTED.test(name));
  for (const file of checked) {
    const done = await deps.runner.run(PRETTIER, ["--check", file], {
      cwd: await deps.root(),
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
  context: CommandContext,
  files: readonly string[],
): Promise<void> {
  if (!files.includes(COMMANDS_FILE)) {
    return;
  }
  const { deps } = context;
  const done = await deps.runner.run(
    "mise",
    ["run", "test-related", README_COMMANDS_SPEC],
    { cwd: await deps.root() },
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

async function flagOn(context: CommandContext): Promise<boolean> {
  try {
    return await localFlagOn(context, QUICK_CHECKS_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${QUICK_CHECKS_FLAG} was not read, so pr open skips the quick checks: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}

export async function quickChecksOf(
  context: CommandContext,
  body: string,
): Promise<void> {
  if (!(await flagOn(context))) {
    return;
  }
  refuseNamedHead(context);
  await declarationRefusal(context, body);
  const files = await changedFiles(context);
  await formatRefusals(context, files);
  await readmeRefusal(context, files);
}
