import { homedir } from "node:os";
import { localFlagOn } from "./guard-local-flag.js";
import { platformDomainOf } from "./guard-leak.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import {
  sessionIdentity,
  sessionLookupFailure,
  sessionNotice,
} from "./guard-identity.js";

export { helpExemptOn } from "./guard-help.js";

type Env = Readonly<Record<string, string | undefined>>;

export const SHELL_AWARE_FLAG = "shell-aware-zsh-rules";
const BASH_NAME = /(^|\/)bash$/;

export function verifiedBash(env: Env): boolean {
  const shell = env["CLAUDE_CODE_SHELL"] || env["SHELL"];
  return shell !== undefined && BASH_NAME.test(shell);
}

const flagOn = (fs: FileSystem, root: string): Promise<boolean> =>
  localFlagOn(fs, root, SHELL_AWARE_FLAG);

const domainFact = (env: Env): { platformDomain?: string } => {
  const platformDomain = platformDomainOf(env);
  return platformDomain === undefined ? {} : { platformDomain };
};

export async function hostFacts(
  env: Env,
  fs: FileSystem,
  root: string,
): Promise<{ home: string; verifiedBash: boolean; platformDomain?: string }> {
  return {
    home: env["HOME"] || homedir(),
    verifiedBash: verifiedBash(env) && (await flagOn(fs, root)),
    ...domainFact(env),
  };
}

export async function terminalRoleFacts(
  deps: CliDeps,
): Promise<{ role?: string; lookupFailure?: string }> {
  const identity = await sessionIdentity(deps);
  const failure = await sessionLookupFailure(deps);
  return {
    ...(identity === undefined ? {} : { role: identity.role }),
    ...(failure === undefined ? {} : { lookupFailure: failure }),
  };
}

export async function terminalNotice(deps: CliDeps): Promise<string> {
  const notice = await sessionNotice(deps);
  return notice === undefined ? "" : `\n${notice}`;
}
