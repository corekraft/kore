import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { activationOn } from "./activation-flag.js";
import {
  ACTIVATION,
  gateActivation,
  gateNone,
  gateStagedRelease,
  NONE,
  parseDeclaration,
  STAGED_RELEASE,
  type Declaration,
} from "./declaration.js";
import { patternNoneOn } from "./pattern-none-flag.js";
import { stagedReleaseOn } from "./staged-release-flag.js";

export async function declarationOf(
  deps: CliDeps,
  body: string,
): Promise<Declaration> {
  const declared = parseDeclaration(body);
  if (!declared.ok) {
    return declared;
  }
  if (declared.pattern === NONE) {
    return gateNone(
      declared,
      await patternNoneOn(deps.fs, await bundleMainRoot(deps)),
    );
  }
  if (declared.pattern === ACTIVATION) {
    return gateActivation(
      declared,
      await activationOn(deps.fs, await bundleMainRoot(deps)),
    );
  }
  if (declared.pattern === STAGED_RELEASE) {
    return gateStagedRelease(
      declared,
      await stagedReleaseOn(deps.fs, await bundleMainRoot(deps)),
    );
  }
  return declared;
}
