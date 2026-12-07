import { JudgeError } from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { harnessConfigOf, ownerOf } from "./judge-shared.js";

export { reviewersOf } from "./judge-shared.js";

export async function ownerLoginFor(
  context: CommandContext,
  repo: string,
): Promise<string> {
  const main = await bundleMainRoot(context.deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no harness config to read the owner's login from, and the owner's approval cannot be told apart. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  const config = await harnessConfigOf(
    context,
    main,
    "The judge reads the owner's login from this file; fix it, then rerun.",
  );
  return config?.ownerLogin ?? ownerOf(repo);
}
