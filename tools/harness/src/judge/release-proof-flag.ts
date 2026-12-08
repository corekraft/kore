import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";

export const RELEASE_PROOF_FLAG = "judge-release-proof";

export async function releaseProofOn(deps: CliDeps): Promise<boolean> {
  const main = await bundleMainRoot(deps);
  return (
    main !== undefined && (await localFlagOn(deps.fs, main, RELEASE_PROOF_FLAG))
  );
}
