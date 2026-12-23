import {
  ACTIVATION,
  activationOn,
  patternNoneOn,
  renderPrBody,
  stagedReleaseOn,
  type PrBody,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { readPrBody } from "./pr-open-body.js";

const NONE = "none";
const STAGED_RELEASE = "staged-release";

export interface DeclarationInput {
  pattern: string;
  issue: number | undefined;
  idea: string;
  expandStep: number | typeof NONE | undefined;
  reason: string | undefined;
  patternOverride: string | undefined;
}

export async function renderedDeclaration(
  context: CommandContext,
  input: DeclarationInput,
): Promise<PrBody> {
  const { deps } = context;
  return renderPrBody({
    body: await readPrBody(
      { inline: context.options["body"], file: context.options["body-file"] },
      { fs: deps.fs, cwd: deps.cwd },
    ),
    pattern: input.pattern,
    ...(input.pattern === NONE
      ? { noneOn: await patternNoneOn(deps.fs, await bundleMainRoot(deps)) }
      : {}),
    ...(input.pattern === ACTIVATION
      ? {
          activationOn: await activationOn(deps.fs, await bundleMainRoot(deps)),
        }
      : {}),
    ...(input.pattern === STAGED_RELEASE
      ? {
          stagedReleaseOn: await stagedReleaseOn(
            deps.fs,
            await bundleMainRoot(deps),
          ),
        }
      : {}),
    ...(input.issue === undefined ? {} : { issue: input.issue }),
    ...(input.idea === NONE ? {} : { idea: input.idea }),
    ...(input.expandStep === undefined ? {} : { expandStep: input.expandStep }),
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.patternOverride === undefined
      ? {}
      : { patternOverride: input.patternOverride }),
    ...(context.options["closes"] === true ? { closes: true } : {}),
  });
}
