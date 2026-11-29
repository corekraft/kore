// Evidence-status rule: the kore/evidence commit status binds a PR's Evidence section to its head by a
// digest, and only `harness pr evidence` posts it, after running the checks the section names (ADR 0195).
// A status posted by hand, through gh api or curl to the statuses endpoint, claims evidence no run
// produced. It is its own rule, `evidence-status`, in audit mode: it warns until the owner activates it
// (AGENTS.md, Audit before enforce). A read of a commit's statuses (commits/<ref>/statuses) and any
// other status context pass.
import { block, type Finding } from "./guard-verdict.js";

const MESSAGE =
  "The kore/evidence commit status carries a digest of the PR body's Evidence section, and only harness pr evidence posts it, after running the checks it names at the head. A status posted by hand claims evidence no run produced. " +
  "Instead, run `harness pr evidence <pr> --run <command>...`, with the --diagram and --test flags its profile needs.";

/** The create-status endpoint, repos/<owner>/<repo>/statuses/<sha>, as a gh api path or a URL. */
const STATUSES_ENDPOINT = /\bstatuses\/[^/?\s]+/;

/** A command that posts to the statuses endpoint: gh api, or curl. */
const postsStatus = (name: string, args: readonly string[]): boolean =>
  ((name === "gh" && args[0] === "api") || name === "curl") &&
  args.some((arg) => STATUSES_ENDPOINT.test(arg));

export function checkEvidenceStatus(name: string, args: string[]): Finding {
  return postsStatus(name, args) &&
    args.some((arg) => arg.includes("kore/evidence"))
    ? block("evidence-status", MESSAGE)
    : null;
}
