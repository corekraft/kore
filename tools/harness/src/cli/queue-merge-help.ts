import type { CommandHelp } from "../runtime/index.js";

export const queueMergeHelp: CommandHelp = {
  purpose:
    "Lands the approved pull requests one at a time, in computed priority order. Each open pull request is ordered by its issue's priority (the lane's priority order, the one lanes-ready lists its tickets in before any critical-path reorder behind lane-critical-path-order). A pull request behind main is brought up to main with gh pr update-branch, a merge commit and never a rebase, and its head then needs its evidence rerun, and a new approval unless the verdict-carry flag is on in the local overlay and a judge approval carries across that clean merge of main onto the new head. The one exception: with the judge-release-proof flag on in the main checkout's local overlay, a release pull request of this repository (head release-please--branches--main) is never updated, and is handled the same whether it is behind main or current. An unapproved pull request whose judge precheck is ready except coverage (CI, scan, evidence and principles review pass on its head, and no full run exists for it yet) gets one dispatch of full.yml's full job for that head, so judge approve can see a green full run there; the run dispatches it and waits for nothing, and lands nothing for it. The first pull request approved on its head, with a passing kore/evidence status there, is the one to land: before it lands, the full suites run on its head, as full.yml's full job dispatched for that head, and the land waits for that run and is refused unless its full job is green for that head. With the verdict-carry flag on in the local overlay, an approved head whose required check is still pending (check, and scan outside app mode) gets a wait-checks step that names the pending checks, and the run goes on to the next pull request. With the same flag on, a head with no kore/evidence status of its own takes the status of an earlier head that a clean merge of main carries to it, and names no evidence when the pull request's commit list does not reach the head. With --repo naming another repository whose full.yml is not on its default branch, there is no full dispatch and no wait: the land goes straight to judge merge, which requires that repository's green check job. It then lands through judge merge, the one land a judge runs. Only one land per run. A full dispatch that fails is reported on its pull request's line as failed: its error, and the run goes on to the next pull request, as a skip does; a branch whose workflow file predates the workflow_dispatch trigger is named as needing update-branch. A failed branch update or land stops the run and names the pull request and its error. It is not GitHub's merge queue: no ruleset changes. A head counts as approved when an approval of that head by the judge or by the owner is newer than any send-back of that head; a judge approval that a later send-back overtakes does not count. With the verdict-carry flag on in the local overlay, a judge approval or send-back carried across a clean merge of main counts on the new head, and a bare owner review does not carry. With the verdict-carry flag on, git first fetches main and the head from GitHub, and a failed fetch carries nothing. A send-back by the judge of a head with no such newer approval holds the head: the queue skips it, names that the judge must judge the head again and approve it only if it passes, and still dispatches the full job for it when only coverage is missing, as for any unapproved head. When a head's reviews or comments cannot be read, the run stops with a refusal that names that pull request and lands nothing; it does not end with an unhandled error. With the local overlay's marker-known-authors flag on, a light pull request's failed verdict counts only from a trusted account; a left-out verdict is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field. With the judge-role-check flag on in the local overlay, it runs only in a session launched with the role product-lead, and checks that role before it changes anything and again before the merge; a --dry-run needs no role. With that flag off, the check refuses no role: it writes what it would say to stderr and to the ledger. With that flag on or off, it refuses outside a checkout. With that flag on, macOS is not supported until a source with clear boundaries is proven.",
  when: "When approved pull requests are waiting to land. With judge-role-check on, the product-lead session runs it from the main checkout, never a judge pane, which cannot merge through the queue; with --dry-run first, to see the steps without changing anything.",
  whenNot:
    "To land one pull request by hand, the judge runs judge merge <pr>. To see a lane's ready work, use queue lanes-ready.",
  flags: {
    "dry-run":
      "Print each pull request's planned step and why, and change nothing: no branch update and no land.",
    repo: "owner/name of another repository whose pull requests this run lands, such as corekraft/undercurrent: its open pull requests are read, and an approved one is landed through judge merge --repo. An app repository reads no kore/evidence status: an approved head counts as having evidence, and its Refs corekraft/kore#<n> line names the kore issue. Its full job runs only when its full.yml is on its default branch; otherwise the land waits on its green check job.",
  },
  examples: [
    {
      command: "harness queue merge --dry-run",
      shows:
        "each open pull request's step in priority order, then that nothing was changed",
    },
    {
      command: "harness queue merge --dry-run --repo corekraft/undercurrent",
      shows:
        "the open pull requests of that repository, each with its planned step, and that nothing was changed",
    },
    {
      command: "harness queue merge --repo corekraft/undercurrent",
      shows:
        "the approved pull requests of that repository: its full job for the head, or none when its full.yml is not on the default branch, then the one that landed through judge merge --repo, or the pull request the run stopped at and its error",
    },
    {
      command: "harness queue merge --dry-run --json",
      shows:
        "the plan as one object: dryRun, the landing pull request and the steps",
    },
    {
      command: "harness queue merge",
      shows:
        "the pull requests behind main brought up to main, the full job dispatched for each unapproved pull request that is ready except coverage (full dispatched), then the one that landed through judge merge, or the pull request the run stopped at and its error",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the run finished: the plan was printed (dry run), or every write that stops a run succeeded, whether or not a pull request landed; a failed full dispatch is reported on its line and does not change the exit code",
    },
    {
      code: 1,
      meaning:
        "refused: GitHub, bd or the ranking could not be read, or a write failed: a branch update, the full suites for the head (no run, a red full job, another head, or still running at the bound), or a judge merge refusal; stderr names the pull request and the error",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "without --dry-run: runs gh pr update-branch for each approved pull request behind main, until the run lands one or a write fails, never for a release pull request under judge-release-proof; dispatches full.yml's full job with gh workflow run for each unapproved pull request that is ready except coverage and has no full run in flight for its head, without waiting for it; before the one land, dispatches full.yml's full job for that head with gh workflow run and waits for it, refusing unless that run's full job is green on the head (none of this for a --repo target whose full.yml is absent from its default branch); then lands at most one pull request through judge merge, which re-runs the precheck, appends its events to the ledger (none for another repository's pull request) and squash-merges; with --dry-run it reads GitHub, bd and the ranking and writes nothing",
  },
  seeAlso: ["judge merge", "queue lanes-ready", "judge precheck"],
};
