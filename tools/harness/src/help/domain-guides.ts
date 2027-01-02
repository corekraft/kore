import type { DomainName } from "../cli/index.js";
import type { DomainGuide } from "./guide.js";

export const domainGuides: Record<DomainName, DomainGuide> = {
  harness: {
    purpose:
      "The harness itself: its version, and the one background wait over pull requests, panes and idea state.",
    flow: "Run the wait command in the background with --pr, --session or --idea; when it settles, act on the state it names and start it again.",
  },
  bundle: {
    purpose:
      "The harness bundle of one worktree: builds skills/bin/harness.mjs for its head, so the Reviewer of that head reads the harness of main.",
    flow: "The lead of the product runs bundle build --worktree <path> from its own terminal when session spawn refuses a stale bundle; a writer reports blocked to its lead instead. For a head that changes tools/harness, session spawn still refuses this bundle until its Reviewer check is on main.",
  },
  plan: {
    purpose:
      "Reads and edits the plan files under infra/plans: the active plan, its open items and its single Next: line. It also checks a feature's work graph (ADR 0192) before its issues are filed.",
    flow: "Run plan active to list the plans, plan next to set the Next: line, plan next --clear to remove it, plan tick to tick an open item, and plan graph-check <parent> to check a feature's work graph, or plan graph-check --from <file> to check a draft before anything is filed. Run plan ranking-ask --ranking <file> to post the product ranking to the owner's inbox (#1923) for an approve; it never defaults on silence. Run plan ranking-record --ranking <file> to write the ranking file from the owner's untagged reply to that item; silence, a tagged reply or an agent's reply writes nothing. Run plan resume --issue <n> with write or read as its operand: write takes the resume state of parked work on stdin and keeps it as the one Resume comment on the issue, checked against main; read prints that comment and reports re-check needed when main has moved on from it (#2231).",
    seeAlso: [
      "plan active",
      "plan graph-check",
      "plan ranking-ask",
      "plan ranking-record",
      "plan resume",
    ],
  },
  cockpit: {
    purpose:
      "Builds the Undercurrent cockpit snapshot of each registered service from its plan file, so the plan block can be checked before anything posts to Undercurrent.",
    flow: "Run cockpit publish --dry-run to print the snapshot of each service that has a plan, with its ideas and uptime empty; add --platform-commit with a full commit to list the platform services of kore-nonprod at that commit. It posts nothing and reads no credential. Run cockpit lane-publish --dry-run to print the record of the lane undercurrent before it is posted. Run cockpit factory-publish --dry-run to print the record of the factory.",
    seeAlso: ["plan active"],
  },
  adr: {
    purpose:
      "Creates, supersedes and moves architecture decision records under docs/decisions and each domain's decisions folder, and keeps their index.",
    flow: "Run adr new to write the next numbered record and its index entry (with --domain, into the domain's folder once its charter is on origin/main), adr show to print the path of a record from its number wherever it lives, adr supersede when a newer record replaces an older one, and adr move to move one domain's records into its folder with every link rewritten.",
  },
  guardrail: {
    purpose:
      "Reads, requests changes to and activates the guardrails that block or warn on tool calls, and generates the settings deny list.",
    flow: "Run guardrail status to read each guardrail, guardrail request to ask a person to approve a mode change, and guardrail activate to apply it only after that approval; guardrail replay checks a rule change against recorded calls first, and guardrail deny keeps the settings deny list in step with the inventory.",
  },
  canary: {
    purpose:
      "Counts the canary prober's minutes, up, down or excluded, for each UTC day of a range read from the log reader of a named kubectl context; it only reads.",
    flow: "Run canary report --from <yyyy-mm-dd> --context <name>, with --to for the last day of a range; it prints one JSON object and writes no file.",
  },
  hook: {
    purpose:
      "The commands the agent host runs on session, prompt and tool events, and the repository checks mise runs; a usage error here exits 1, so a typo cannot block a tool call.",
    flow: "Each host event names its command in .claude/settings.json: SessionStart runs context and record session-start, UserPromptSubmit runs delta, PreToolUse runs guard, and PostToolUse, PostToolUseFailure and Stop run feedback; run one by hand with stdin from /dev/null to see its output.",
    seeAlso: ["guardrail status", "retro due"],
  },
  host: {
    purpose:
      "Judges the commits of main against the accept rule of the host update, and against the holds of the rollout timer of kore-vps, except its image-signer hold, and reports what each rule accepts or holds. It applies nothing and reaches no host.",
    flow: "Run host accept with --since for the applied commit; each held commit is named with its reasons, and a held range leaves the host where it is. Run host rollout with --since, --release and --host-applied to judge the commits after the applied commit against the rollout timer's holds; it reports only, and needs all three flags.",
  },
  "gh-reader": {
    purpose:
      "Serves the gh wrapper on the agent hosts, which sends known read calls to the read-only kore-reader App instead of the owner's login.",
    flow: "Run gh-reader token to print a read-only kore-reader token on stdout; the gh wrapper runs it to renew the token it holds in the kernel keyring, and nothing writes the token to disk.",
    seeAlso: ["gh-reader token"],
  },
  session: {
    purpose:
      "Starts, waits for, messages and closes the Claude sessions that run as hc terminals, checks the agent terminals, and reports a role's tier.",
    flow: "Run session spawn, then session wait for its name to collect its report; once the report is recorded, end the pane with hc kill and then hc rm on its terminal, and run session prune --apply once its pull request is merged to remove the worktree.",
    seeAlso: ["harness wait"],
  },
  panes: {
    purpose:
      "Stops live agent panes on this host before a kernel reboot, recording each, and starts again only the panes that record lists afterwards. While the kernel-reboot-in-window flag is on, a session stops only the panes it created outside the scheduled reboot window, and the window stop, behind the same flag, would notify every live pane and stop the rest after a grace period, but it refuses until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes --window.",
    flow: "Run panes stop --yes before the reboot, and panes restart after the host is back. While kernel-reboot-in-window is on, panes stop --window would notify each live pane, wait a grace period and stop the rest in the scheduled reboot window, but no window is held now, so it refuses until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it; outside a window, panes stop --yes stops only the panes this session created. Stop carries an earlier record forward and stops only the panes still live. Restart reruns each recorded launch and names any pane it cannot run.",
    seeAlso: ["session spawn", "session prune"],
  },
  triage: {
    purpose:
      "Moves each needs-triage issue to an agent or to the owner, or says why it could not (ADR 0215).",
    flow: "The kore-agents timer runs triage run once an hour while the loop-triage flag is on; run it by hand after adding the labels a left issue lacked.",
  },
  skill: {
    purpose:
      "Audits the skills under skills/ against their description and body budgets.",
    flow: "Run skill audit after editing a skill to see whether its description or its body is over budget.",
  },
  idea: {
    purpose:
      "Records the harness ideas: each one's hypothesis, measurement and safety pattern, mirrored to its GitHub issue.",
    flow: "Run idea new to create one, idea sync to mirror it to its issue, and idea list or idea show to read them back.",
  },
  outcome: {
    purpose:
      "Records an idea's measured outcome on its record and its issue, and closes the issue once the outcome is recorded.",
    flow: "Run outcome record with the result (confirmed, refuted or inconclusive), its evidence and its summary; it publishes the outcome and closes the issue, and rerunning it with the same flags finishes publishing when a run stopped partway.",
  },
  secret: {
    purpose:
      "Scans a ledger or evidence file for secret values, and reports each one by file and line without showing the value. It runs in audit mode and refuses nothing.",
    flow: "Run secret scan <file>. Each finding is written to stderr; remove the value from the file, and rotate it if it is live.",
    seeAlso: ["ste check"],
  },
  ste: {
    purpose:
      "Checks a spec, a plan or a brief against the ASD-STE100 Simplified Technical English rules that a tool can measure, before it is issued (ADR 0225).",
    flow: "Run ste check <file>, or pipe the text on stdin; rewrite each finding it lists and run it again until it passes. decision post brief runs the same check as an audit.",
    seeAlso: ["ste check", "decision post"],
  },
  proof: {
    purpose:
      "Rehearses a flag locally at the head commit before its live proof: its named tests, its flag-off render against main's, and its flag-on render, written as an evidence record; then orders the rehearsed flags for the kore-vps bring-up.",
    flow: "Run proof rehearse with the flag's name and each test as --test, then read the verdict and the evidence record it names; a rehearsal that passes at the head is the condition for the flag's slot on kore-vps. Run proof slots to see the bring-up order of the rehearsed flags.",
    seeAlso: ["proof rehearse", "proof slots", "pr evidence"],
  },
  decision: {
    purpose:
      "Routes the questions the panes raise: the advisor decides what it may, and reserved questions go to the owner.",
    flow: "Run decision make to post the advisor's decision, and decision ask to post a reserved question to the owner. Both are refused while the decision-advisor flag is off.",
    seeAlso: ["decision make", "decision ask"],
  },
  flag: {
    purpose:
      "The feature flags: an audit of each flag's proof, and activation, which turns a flag on only after its outcome is recorded.",
    flow: "Run flag progress --environment <env> to read, for one environment, each flag that applies, its proof and the next flag to prove; run flag audit to fail on any flag that is on without a recorded proof, then flag activate for a flag whose verification outcome (a live run, or an owner waiver) is recorded for that environment.",
  },
  platform: {
    purpose:
      "The platform rollout record: one ledger event per rollout of a release to an environment, and the drift check that compares the last one with the cluster's installed charts.",
    flow: "After `kore platform up --environment vps` from a release's locks, run platform rollout-record with the tag and both locks; to check for drift, pipe `kore platform status --environment vps --json` into platform rollout-drift.",
    seeAlso: ["platform rollout-record", "platform rollout-drift"],
  },
  ruleset: {
    purpose:
      "Syncs the repository's GitHub rulesets from .github/rulesets and summarizes what a candidate ruleset would block.",
    flow: "Run ruleset sync --dry-run to plan a ruleset file, ruleset sync --confirm to apply it once the operator agrees, and ruleset insights to see what the evaluate-mode candidate would have blocked before it is activated.",
  },
  status: {
    purpose:
      "One read-only report of where the work stands: plan items, ideas by state, open owner questions, recent stages and the tick's heartbeat.",
    flow: "Run harness status whenever you need the picture; it changes nothing.",
    seeAlso: ["ledger list"],
  },
  judge: {
    purpose:
      "The judge's gate on a pull request: its verdict, its diff and its body audit, and the approve, merge and send-back that only the judge pane runs.",
    flow: "Run judge precheck to read a PR's verdict, judge diff to read its change, judge release-proof to prove that a release pull request holds only its release, and judge declaration to audit a body on stdin, or with a PR number and --repo that PR's body; once the precheck passes, judge approve then judge merge, and judge send-back returns a failing change to its writer.",
  },
  review: {
    purpose:
      "The principles review of a pull request: running the Reviewer and posting a verdict.",
    flow: "Run review run to have a principles-review Reviewer read a PR's head and post its verdict; review post posts findings a Reviewer reported, in the format the precheck reads.",
  },
  pr: {
    purpose:
      "Opens a pull request with its declared safety pattern, reads its checks, and says what its writer must fix for the judge's precheck.",
    flow: "Run pr open with --run to open a PR and write its Evidence section and kore/evidence status, pr checks --wait to follow its checks, pr check to list the failures its writer owns to fix, and pr body to rewrite the summary of an open PR whose scope has widened.",
  },
  ledger: {
    purpose:
      "The stage ledger, the record of what happened, read and appended only through these commands.",
    flow: "Run ledger record to append one validated event, ledger list to read events by session, idea, kind or time, and ledger poll-github to append what GitHub shows, and ledger watch to append what the hc terminals report.",
    seeAlso: ["ledger list", "flow report"],
  },
  flow: {
    purpose:
      "Reads the ledger into the stage report: each stage's active and waiting time, toil, work in progress and the metrics ideas measure.",
    flow: "Run flow report over a window to see where the time goes; it reads the ledger and writes nothing. Run flow scorecard --dry-run to read the loop's weekly goal and guard figures; without it, and only with the loop-scorecard flag on, it writes them into the owner-items issue.",
  },
  queue: {
    purpose:
      "The work queue: approved ideas and pending judge send-backs, and the escalation that relaunches a writer on a stronger model.",
    flow: "Run queue next to list what to work on, oldest first (the whole ticket frontier behind tick-ticket-queue); queue escalate --check to count a PR's send-backs and name the writer model; queue escalate to record the escalation at two send-backs; queue lanes-ready <lane> to list a lane's ready items in priority order, then the flow limits (audit reports, never refuses; behind lane-critical-path-order, with lane-factory-budget on too, the list puts a ready critical-path product ticket before the factory tickets ahead of it, except a bug with a tier:now- label; behind lane-factory-budget the list reports factory tickets at the factory share limit, dropping them only when the factory-budget guardrail enforces, and records the audit window's factory-budget events only with --record); queue merge --dry-run to print the merge queue's steps in priority order, and queue merge to bring each approved pull request behind main up to main, until the run lands one or a write fails, landing the first ready one through judge merge.",
  },
  retro: {
    purpose:
      "The retrospective: says when a retro is due, and records the trigger for one.",
    flow: "Run retro due to see whether one is due, and after the retro runs, retro record to log its trigger and move the Last retrospective marker.",
  },
  evaluate: {
    purpose:
      "After a harness idea's measurement window, compares its hypothesis metric before and after and records whether the change was confirmed, refuted or inconclusive.",
    flow: "Run evaluate for an idea once its window has passed; it refuses inside the window and reads the metric from the ledger, never from an agent.",
  },
  orchestrate: {
    purpose:
      "Drives approved ideas to a recorded outcome through the writer, the judge and the send-back loop.",
    flow: "Run orchestrate tick --idea <n> --loop for one idea to take it through writer and judge; orchestrate tick alone advances each approved idea one step per pass behind the orchestrator-tick flag; orchestrate plan records a work plan for a tick; orchestrate self-update [--every <seconds>] pulls main and rebuilds the bundle on a host that runs no tick.",
  },
  approve: {
    purpose:
      "Applies ready-for-agent to a harness idea whose change is reversible and whose metric has history, and leaves any other for a person.",
    flow: "Run approve --idea for an idea to get its verdict; with the automatic-approval flag off it writes nothing and only reports the verdict.",
  },
  lanes: {
    purpose:
      "Mirrors GitHub's open issues and pull requests into bd for the plan 18 lanes: creates the missing items, adds the missing blocks edges and closes what GitHub has closed.",
    flow: "Run lanes sync --dry-run to read the bd writes it would make, then lanes sync to apply them; sync only adds and closes, so a rerun after a failed write is safe.",
  },
  "main-red": {
    purpose:
      "Reads whether main is red: a push run of check.yml on main that failed, is still running as a rerun, or ended unknown, and no rerun, repair pull request or passed full run dispatched on main clears.",
    flow: "Run main-red status to print the red runs of main, with the fixes, and exit 1 while main stays red; in enforce mode the judge's merge refuses a pull request while main is red, unless the pull request is a repair that names the failed run.",
  },
  "merge-time": {
    purpose:
      "Measures the time from the push of a pull request to its merge, as the middle value and the slowest of 9 in 10 of the most recently updated merged pull requests.",
    flow: "Run merge-time report to print those two values, with the count of merges that have a push time; add --limit <n> to read n merges, from 1 to 100, and --json to print each merge's minutes. Run merge-time requests to print the GitHub requests of each merge, read from the gh call log. It reads GitHub and changes nothing.",
  },
  capability: {
    purpose:
      "Each planned capability's status, written from its evidence: the decision, contract, implementation and live proof recorded for it in GitHub, the flag records and the ledger, never by hand.",
    flow: "Run capability status to read each capability's status against its evidence, capability status --check in a check that fails on any difference, and capability status --write to rewrite the status tokens that differ.",
    seeAlso: ["flag audit"],
  },
  products: {
    purpose:
      "Gives each open issue named in the product table of docs/domains/context-map.md exactly one product-<slug> label (plan 18 Step 4, ADR 0193), so each product lane sees its whole backlog. Audits that every open issue carries exactly one such label, excluding the containers the context map's exempt list names (#2284), and, with pr-paths, that a pull request's changed paths stay inside the product its linked issue names (#2286).",
    flow: "Run products apply --repo <owner/name> --dry-run to read the labels it would create and the issue edits it would make, then products apply to make them; a rerun changes nothing once the labels are in place, and --override <issue>=<slug> re-applies a researcher's correction. Run products check --repo <owner/name> to list each open issue without exactly one product label; it reports and exits 0. Run products pr-paths <pr> --repo <owner/name> to audit one pull request's changed paths against the product its linked issue names; it reports each path outside that product and exits 0.",
    seeAlso: ["lanes sync", "products pr-paths"],
  },
};
