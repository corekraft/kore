import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { linkPathsOf } from "./pr-open-links.js";

type Git = Pick<Runner, "run">;

const MISSING_PATH = /does not exist in 'HEAD'/;
const UNCOMMITTED_PATH = /exists on disk, but not in 'HEAD'/;
const ROOT = ".";

export async function referencesGate(
  runner: Git,
  root: string,
  body: string,
): Promise<void> {
  const refusals = await missingLinks(runner, root, linkPathsOf(body));
  if (refusals.length > 0) {
    throw new JudgeError(
      `the PR body names files that HEAD does not have:\n- ${refusals.join("\n- ")}\nFix each link, then rerun \`harness pr open\`.`,
    );
  }
}

async function missingLinks(
  runner: Git,
  root: string,
  paths: readonly string[],
): Promise<string[]> {
  const refusals: string[] = [];
  for (const path of paths) {
    if (path === ROOT) {
      continue;
    }
    if (path === ".." || path.startsWith("../")) {
      refusals.push(
        `${path}: points outside the repository. Write the link from the repository root, such as \`docs/index.md\`. For a page that is not a file, such as a pull request, use its full GitHub URL.`,
      );
      continue;
    }
    const done = await runner.run("git", ["cat-file", "-e", `HEAD:${path}`], {
      cwd: root,
    });
    if (done.code === 0) {
      continue;
    }
    if (UNCOMMITTED_PATH.test(done.stderr)) {
      refusals.push(
        `${path}: exists in the working tree but is not committed to HEAD. Commit the file, or remove the link.`,
      );
    } else if (MISSING_PATH.test(done.stderr)) {
      refusals.push(
        `${path}: no such file at HEAD. Fix the link to a file that exists, or remove it.`,
      );
    } else {
      throw new JudgeError(
        `git could not check ${path} at HEAD: ${done.stderr.trim()}. Fix that git error, then rerun \`harness pr open\`.`,
      );
    }
  }
  return refusals;
}
