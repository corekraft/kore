import { join } from "node:path";
import { HARNESS_CONFIG, parseHarnessConfig } from "../flow/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { AuthorTrust } from "./trust.js";

export type TrustRead =
  { readonly value: AuthorTrust | undefined } | { readonly error: string };

export async function ownerTrustOf(
  fs: FileSystem,
  root: string,
  on: boolean,
): Promise<TrustRead> {
  if (!on) {
    return { value: undefined };
  }
  const file = join(root, HARNESS_CONFIG);
  if (!(await fs.exists(file))) {
    return {
      error: `The marker-known-authors flag is on, but ${HARNESS_CONFIG} is missing, so no owner login can be trusted. Set ownerLogin there, then rerun.`,
    };
  }
  const config = parseHarnessConfig(await fs.readFile(file), HARNESS_CONFIG);
  if ("error" in config) {
    return { error: config.error };
  }
  if (config.ownerLogin === undefined) {
    return {
      error: `The marker-known-authors flag is on, but ${HARNESS_CONFIG} names no ownerLogin, so no owner login can be trusted. Set ownerLogin there, then rerun.`,
    };
  }
  return { value: { owner: config.ownerLogin } };
}
