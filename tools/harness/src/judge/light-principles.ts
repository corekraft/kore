import type { CommandContext } from "../runtime/index.js";
import type { Check, PrView } from "./checks.js";
import { parseDiff } from "./diff.js";
import { lightReview } from "./light-review.js";
import { lightFields, lightPathOn } from "./precheck-light.js";
import { declarationOf } from "./precheck-pattern.js";
import { readDiff } from "./pr-read.js";

export async function lightPrinciplesOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  view: PrView,
): Promise<Check | undefined> {
  if (!(await lightPathOn(context.deps.fs, root))) {
    return undefined;
  }
  const declaration = await declarationOf(context.deps, view.body);
  if (!declaration.ok) {
    return undefined;
  }
  const diff = await readDiff(context, root, repo, pr, view);
  const light = await lightFields(
    context,
    root,
    declaration,
    parseDiff(diff.text),
    diff.text,
  );
  return light.light === true ? lightReview(view) : undefined;
}
