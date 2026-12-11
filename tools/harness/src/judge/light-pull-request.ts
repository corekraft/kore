import type { CommandContext } from "../runtime/index.js";
import type { PrView } from "./checks.js";
import { parseDeclaration } from "./declaration.js";
import { parseDiff } from "./diff.js";
import { lightFields } from "./precheck-light.js";
import { readDiff } from "./pr-read.js";

export async function isLightPullRequest(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  view: PrView,
): Promise<boolean> {
  const declared = parseDeclaration(view.body);
  if (!declared.ok) {
    return false;
  }
  const diff = await readDiff(context, root, repo, pr, view);
  const light = await lightFields(
    context,
    root,
    { pattern: declared.pattern, idea: declared.idea },
    parseDiff(diff.text),
    diff.text,
  );
  return light.light === true;
}
