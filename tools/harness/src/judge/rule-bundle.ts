import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { ruleFilesOf, ruleHashOf } from "./none-rule.js";

declare const __HARNESS_RULE_SOURCES__: string | undefined;

const REBUILD = "Run `npm --prefix tools/harness run build` to rebuild it";

export function bundledRuleSources(): Record<string, string> | undefined {
  return typeof __HARNESS_RULE_SOURCES__ === "string" &&
    __HARNESS_RULE_SOURCES__ !== ""
    ? (JSON.parse(__HARNESS_RULE_SOURCES__) as Record<string, string>)
    : undefined;
}

export function ruleDrift(
  checkout: Readonly<Record<string, string>>,
  bundled: Readonly<Record<string, string>> | undefined,
): string | undefined {
  if (bundled === undefined) {
    return `The built bundle records no none-rule sources, so the replay cannot check which rule it runs. ${REBUILD}, then rerun the replay.`;
  }
  const names = [
    ...new Set([...Object.keys(checkout), ...Object.keys(bundled)]),
  ].sort();
  const differing = names.filter((name) => checkout[name] !== bundled[name]);
  return differing.length === 0
    ? undefined
    : `The none rule sources differ from the built bundle: ${differing.join(", ")}. ${REBUILD} from this checkout, then rerun the replay.`;
}

export async function checkedRule(
  fs: FileSystem,
  root: string,
  bundled: Readonly<Record<string, string>> | undefined,
): Promise<string> {
  const files = await ruleFilesOf(fs, root);
  const drift = ruleDrift(files, bundled);
  if (drift !== undefined) {
    throw new JudgeError(drift);
  }
  return ruleHashOf(files);
}
