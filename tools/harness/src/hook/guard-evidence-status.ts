import { block, type Finding } from "./guard-verdict.js";

const MESSAGE =
  "The kore/evidence commit status carries a digest of the PR body's Evidence section, and only harness pr evidence posts it, after running the checks it names at the head. A status posted by hand claims evidence no run produced. " +
  "Instead, run `harness pr evidence <pr> --run <command>...`, with the --diagram and --test flags its profile needs.";

const STATUSES_ENDPOINT = /\bstatuses\/[^/?\s]+/;

const postsStatus = (name: string, args: readonly string[]): boolean =>
  ((name === "gh" && args[0] === "api") || name === "curl") &&
  args.some((arg) => STATUSES_ENDPOINT.test(arg));

export function checkEvidenceStatus(name: string, args: string[]): Finding {
  return postsStatus(name, args) &&
    args.some((arg) => arg.includes("kore/evidence"))
    ? block("evidence-status", MESSAGE)
    : null;
}
