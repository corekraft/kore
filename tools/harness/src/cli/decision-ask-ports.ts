// The ports `decision ask` hands to askOwner: the flags, the brief issue read through gh, the idea's target, the
// label and comment written through gh, and decision.routed recorded through the ledger. The command builds them
// once the ledger is open; the brief's read is decision-ask-read.ts.
import {
  askOutsideProductOn,
  DecisionError,
  decisionFlagOn,
  decisionResearchFirstOn,
  type AskPorts,
} from "../decision/index.js";
import { IdeaRepository, issueTarget, numberedIssue } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { readIssue } from "./decision-ask-read.js";

export function askPorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): AskPorts {
  const { deps } = context;
  return {
    env: deps.env,
    flagOn: () => decisionFlagOn(deps.fs, root),
    researchFirstOn: () => decisionResearchFirstOn(deps.fs, root),
    outsideProductOn: () => askOutsideProductOn(deps.fs, root),
    read: (target) => readIssue(deps.runner, root, target),
    async target(ref) {
      const record = await new IdeaRepository(deps.fs, deps.clock, root).get(
        ref,
      );
      const at = await issueTarget(deps.runner, root, record);
      return { idea: record.number, ...at };
    },
    async issue(number) {
      return numberedIssue(deps.runner, root, number);
    },
    async label({ number, repo }, label) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "edit", number, "--repo", repo, "--add-label", label],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue edit failed for issue #${number}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
    },
    async post({ number, repo }, body) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "comment", number, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue comment failed for issue #${number}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
      return done.stdout.trim();
    },
    async record(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.routed",
        occurredAt: deps.clock.now().toISOString(),
        ...(event.idea === undefined ? {} : { idea: event.idea }),
        label: event.label,
        route: event.route,
        signal: event.signal,
        number: event.number,
        ...(event.pane === undefined ? {} : { pane: event.pane }),
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}
