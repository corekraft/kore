# Lane protocol

This is the versioned copy of the lane protocol. The source the lanes run from
is `~/lanes/PROTOCOL.md` on kore-agents, which this repository does not change.
This copy follows that source (lanes from 2026-11-23, bd work graph from
2026-11-28) and carries the coordinator rule from #2245.

The owner turned the orchestrator tick off (#1921). Eleven long-running sessions
replace it. Ten are **lane leads**, each owning one set of tickets. One is the
**coordinator** (`kore-lanes`). Sequencing lives only in GitHub blocked-by links,
which were settled on 2026-11-23. Any ticket with zero open blockers can start,
and no two unblocked tickets share a hot file.

t4, the owner's own kore-agents main session, is not running (its #1880, #1884
and #1683 are closed). If the owner starts it again, leave it, its panes and
worktrees alone, and never message it (only the coordinator does).

Checkout: `~/development/corekraft/kore` (the main checkout, kept on clean
`main`). Harness: `node skills/bin/harness.mjs <domain> <command>` (`H` below).
Read `AGENTS.md` once.

## The work graph: bd (from 2026-11-28)

The owner moved the lanes onto bd (beads 1.3.4, installed by the `agents`
Ansible role). The database is `~/lanes/beads` (`export
BEADS_DIR=~/lanes/beads/.beads`). GitHub stays the source of truth:
`~/lanes/bd-sync.py`, which only the coordinator runs, mirrors open tickets, open
PRs and blocked-by links into bd, and closes what GitHub closed. After the
cutover, `harness lanes sync` (merged in #2340) replaces `bd-sync.py`.

- **Items:** `kore-<n>` is issue #n; `kore-pr<n>` is PR #n, and it blocks the
  ticket it refs.
- **Labels:** `lane-<lane>`, `gh-<n>` or `pr-<n>`, `owner-action`
  (ready-for-human or needs-info), `live-proof`.
- **Priority:** P0 open PRs (land them first), P1 owner-gated prep, P2 tickets.
- **Lanes (10):** factory (PR #1983 and its ideas, first), flags, observe,
  capacity, appmodel, delivery, backup, dns, ingress, local.
- **Feature check:** `harness plan graph-check <parent>` reads a feature's
  issues and every issue they are blocked by, prints the critical path, and
  fails on a cycle or a finding ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)). `plan graph-check --from <file>`
  checks a draft graph before any issue is filed. `plan graph-check --all`
  checks every open issue as one graph. Its guardrail `graph-check-whole` is
  not in the inventory yet, so the check is audit: it reports and exits 0, and
  unshaped open tickets are counted as legacy, not failed, until the shape
  labelling pass. It reads GitHub and writes nothing.
  `plan graph-check --label <name>` checks one label's open issues the same
  way. `--measure` adds the trial's three numbers (chain depth, parallel items
  and live gates) for a feature or a label, and `--json` writes them as a
  record; `--baseline <file>` reads that record back and evaluates the trial
  gate (two of three targets, [Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md) and [Dependency-Shaped Work, in the Product Lanes Plan](../../infra/plans/18-product-lanes.md#step-3-dependency-shaped-work)).

## Lane lead: never edit code yourself

You drive tickets through writers and judges. You change no file in the
repository. Only the coordinator runs `git pull` in the main checkout.

### Loop, up to 3 tickets in flight per lane (owner, 2026-11-29)

Keep up to 3 tickets in flight: claim the next ready one while earlier ones wait
on a writer, a judge or CI. Priority 0 first: it is the chain to #2276 that sets
the [Product Lanes Plan](../../infra/plans/18-product-lanes.md)'s finish date. Two tickets in flight never share a `## Files` entry (the
graph's hot-file edges already enforce this; re-check before claiming).

0. **On start, resume first.** `bd list -l lane-<lane> --status in_progress
--json`: those are yours from before a relaunch (`bd ready` does not list
   them). Pick each up where its PR and panes left it.
1. **Frontier.** `bd ready -l lane-<lane> --json`, highest priority first, then
   `bd update <id> --claim`. Before spawning, confirm on GitHub (bd can lag a
   sync) that it is still startable:
   - `gh api repos/corekraft/kore/issues/N/dependencies/blocked_by --jq
'[.[]|select(.state=="open")]|length'` is `0`;
   - it is labelled `ready-for-agent`, and not `paused`, `ready-for-human` or
     `needs-info`;
   - it has no assignee;
   - no open PR references it (`gh pr list -R corekraft/kore --state open
--search "N in:body"`).

   For a `kore-pr<n>` item, skip the spawn: go to step 5 with that PR (or send
   its writer the merge from main when it conflicts). For an `owner-action`
   item, do the prep (step 2b) instead of a writer.

2. **Read before spawning.** Read the issue and all its comments (`gh issue view
N --json body,comments`).
   - **Advisor decisions** in the comments override the body.
   - **Stale or obviously done** (criteria already met in main): comment the
     proof and close it ([An outcome issue closes on recorded proof, not on merge](../decisions/0097-an-outcome-issue-closes-on-recorded-proof-not-on-merge.md) permitting), or move on.
   - **Open decision:** send it to the advisor (`H decision make`, see
     `--help`).
   - **Reserved decision** ([Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md): destruction, credentials, external
     actions, flag activation, reversing an accepted ADR): use `H decision
ask --idea <n>`, or `H decision ask --issue <n>` for a plain ticket with no
     idea record. That labels the issue, and you skip it.
     2b. **Owner-gated (ready-for-human) prep.** Do every step short of the owner's
     act and post it on the issue: a ready-to-run wizard script for a kore-vps
     apply or proof (the main session on the Mac runs kore-vps proofs, see Coordinator step
     4), a one-page choice with the advisor's recommendation for a reserved
     decision, or a pinned-head summary for a pattern ruling. Then `bd update <id>
--status blocked` and tell the coordinator.
3. **Spawn the writer** from the main checkout:
   `H session spawn --role writer --worktree --effort high --idea N --name
issue-N-<word> --brief "Work issue #N: <title>. Read the issue and every
comment first; later advisor or owner comments override the body. Follow
.claude/agents/writer.md. Open the PR with harness pr open, Refs #N."`
   - It runs on Haiku (the definition).
   - Escalate to Sonnet (`--model claude-sonnet-5-6 --reason "<why>"`) only for a
     design-heavy ticket, or when `H queue escalate --check` says so after
     send-backs.
   - Never use Opus or Fable.
4. **Wait** with `H harness wait <session-name>` (see `--help`), never sleep or
   poll. Then `H session wait <name>` prints its result.
5. **Review and judge.**
   - Run `H review run <pr>`, then `H judge precheck <pr> --json`. Read `light`
     from that output; the text summary does not print it.
     With the `review-at-open` flag on, `pr open` has already started the review
     in the background, so `review run` on a head that already has a verdict
     posts nothing. With the `review-delta` flag on, a re-review after a send-back
     is briefed with the last verdict and only the change since it, when that verdict
     has a review-run line that names its head and a bundle equal to `tools/harness`
     at the merge base; otherwise the re-review reads the whole difference against main.
   - **Precheck fails:** `H judge send-back <pr> --reason ... --category ...`,
     close the old writer, and relaunch a fresh writer with `--pr <pr>` and the
     same `--idea`.
   - **Precheck passes:** `H session spawn --role judge --name pr<pr>-judge --pr
<pr> --idea N --brief "Judge PR #<pr> for issue #N. Approve with judge
approve, then judge merge (the kore-judge App token has contents:write, ADR
0205)."`, then wait. When the precheck reports `light: true`, add `--model
claude-sonnet-5-6` to that spawn, because `judge approve` refuses a light pull
     request from a judge on any other model.
   - **Judge approved and merged:** continue at step 6. If its `judge merge`
     failed, `hc send kore-lanes "<lane>: merge #<pr>"`; the coordinator runs
     the merge; wait for its reply (`hc wait kore-lanes`), then continue at step 6.
   - **A PR that conflicts or falls behind main:** `H session send <writer>
"merge origin/main into your branch (never rebase or force-push), fix
conflicts, push, run pr check"`.
   - **Third send-back:** stop the ticket, comment why on the issue, and tell the
     coordinator.
6. **After the merge.** End your panes: `hc kill <terminal>`, then `hc rm <terminal>`, with the terminal from `hc ls --label kore-session=<name>`. Then:
   - **Unit proof is enough** (no flag to prove live, no host): close the issue
     with a comment citing the PR.
   - **Needs a live run:** add the `live-proof` label, comment the line
     `Environment: vps`, leave it open, and
     `hc send kore-lanes "<lane>: #N live proof owed (<what to run>)"`.
   - **Needs the owner, or kore-vps for other than a live run:** comment exactly what the owner must run,
     add `ready-for-human`, and tell the coordinator.
7. **bd.** `bd close <id> --reason "<PR or proof>"` once GitHub closed or merged
   it; `live-proof` or owner-gated: `bd update <id> --status blocked`. Never edit
   another lane's items. A ticket your lane files on GitHub (a split, a
   follow-up): create its bd item yourself, with `bd create "#<n> <title>" --id
kore-<n> -l lane-<lane>,gh-<n> --deps <blocker ids>`, so the sync keeps it in
   your lane.
8. Next item.

### Bounds

- **Load:** run `uptime` before each spawn. If the 1-minute load is above 14 (2x
  the 7 CPUs, owner 2026-11-29; 7 CPUs since 2026-12-07), or less than 8 GB of memory is available, wait.
  A live run kore-lanes has queued outranks new spawns: while kore-lanes says one
  is waiting for load, start nothing new. Otherwise wait: `hc wait kore-lanes
--timeout 600`, then re-check.
- **Host lease:** a writer spawn refused because a live run holds it is not an
  error; retry after the wait above.
- **Nothing startable in your lane:** wait on the PR that blocks you (`H harness
wait <pr>`). If no PR exists yet, run `hc wait kore-lanes --timeout 1800` and
  re-check the frontier.
- **Owner messages:** a message without an hc tag is the owner's and outranks
  this file.

### Never

- Run `harness flag activate`, merge by hand, or push to `main`.
- Run `kore local up` or any live run (the main session on the Mac does each
  live run, on kore-vps).
- Reach `kore-vps` (only the main session on the Mac does, one slot at a time), or dispatch
  `live.yml`, the nightly or a release.
- Touch another lane's tickets.
- Edit `AGENTS.md` or [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) outside a ticket that says so.
- Stop or restart the hc core, or close a terminal you did not start.

### Reporting and the end

- **Reports:** send one short line to the coordinator for each merge, block or
  owner item: `hc send kore-lanes "<lane>: ..."`.
- **Lane done:** when `bd ready -l lane-<lane>` is empty and every lane item is
  closed, blocked (owner-action or live-proof), or waits on another lane's item,
  send `hc send kore-lanes "<lane>: DONE <summary>"`. The goal is then met.

## Product leads stand only while they have ready work (the Product Lanes Plan step "Product Lanes Run", #2352)

A product's lead stands only while the product has ready work. `harness lanes
sync` reads GitHub's open graph once and proposes, read-only, the one product
lead to start next and each running product lead (the live hc terminal
`lane-product-<slug>`) whose product has no ready work left, which the
coordinator stops. The proposal starts and stops nothing.

A researcher, challenger or judge spawned for an item with a `product-<slug>`
label gets that product's domain documents in its brief: the charter, the
capabilities and the glossary under `docs/domains/<slug>/`, read through the kb
records ([Each domain keeps its own charter, capabilities, glossary and ADRs](../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
The spawn finds the item's product from its `--idea`. An item with no product
label, or a product with no folder such as a cross-domain product, names no
document. So no standing pane holds a product's expertise; its documents do.

## Coordinator (kore-lanes)

Each pass, about every 20 minutes or when a lane reports:

0. **Sync bd.** `cd ~/lanes/beads && BEADS_DIR=~/lanes/beads/.beads python3 -I
~/lanes/bd-sync.py` (about 20 s). After the cutover, `harness lanes sync`
   replaces `bd-sync.py`. After an owner acts on an owner-action item, `bd update
<id> --status open` so its lane picks it up.
1. **Update main.** In the main checkout, on clean `main` only: `git pull
--ff-only`, then `mise run harness-build` when `tools/harness` changed.
2. **Merges.** For each "merge #<pr>" a lane sends: in the main checkout run `H
judge merge <pr>` (it re-runs the precheck, pins the head and squash-merges
   with the owner's login; the judge pane cannot). On success reply `hc send
<lane> "merged #<pr>"` and pull. On "merge conflicts" or BEHIND reply `hc send
<lane> "#<pr> conflicts: have the writer merge origin/main"`. Never `gh pr
merge` by hand and never `--admin`.
3. **Lane health.**
   - **A lane terminal has exited or is in `error`:** relaunch it with
     `~/lanes/relaunch.sh <lane>`. That starts it top-level, in its own Herdr
     tab, from the same goal file. Never use a plain `hc run`, which would make
     the lane your child.
   - **A lane is `blocked`:** read its screen and report to the owner. Never
     answer a permission prompt yourself.
4. **Live proofs (kore-vps only).** A live run happens only on kore-vps. The
   main session on the Mac does this step, runs each command against
   kore-vps and records each outcome. No live run and no cluster starts on kore-agents. The tailnet blocks
   agents on kore-agents from kore-vps. Do not work around that block. A live
   proof waits on [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404).
   See the 2026-12-08 refinement of [Live proofs run on kore-vps, top cross-domain products first](../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md).
   A kore-vps proof or apply is a live run like any other, one at a time, through the same lease, and never two at once on either
   host. Lane factory gets the first slot. Run one at a time, only when the
   1-minute load is below 5.6 (80% of the 7 CPUs, owner rule 2026-11-24; 7 CPUs since 2026-12-07), at
   least 8 GB of memory is available (`free -g`), and no live run holds the
   lease.
   - Take the oldest open `live-proof` ticket with no run report comment. A
     ticket with one has had its run; run it again only by choice. Spawn no
     live-proof writer.
   - The run:
     - run against `kore-vps` only the commands the issue names;
     - post each flag's result (its idea, confirmed or refuted, commit,
       evidence, summary, and the flagged path while proof-provenance is on in
       the local overlay) as a comment on the ticket;
     - never run `harness flag activate`.
   - **Every live run on the host goes through you, t4's included (owner rule
     2026-11-24).** t4 asks for a slot with hc send; reply "go" or "hold" and fit
     it into the one-at-a-time queue.
   - Record each outcome with `harness outcome record`. Keep `live-proof` on the
     ticket until its outcome is recorded and the issue is closed, so
     `tick-ticket-queue` never picks the ticket up as a plain one. Close the
     issue only once the outcome is recorded, if the run passed and nothing else
     is owed; then remove `live-proof`.
5. **Owner needs.** Write only inside the `lanes-status` block of #1923. Its
   markers are added by #2245. Anything the coordinator finds that needs the owner
   is filed as a `shape:decision` brief from the form, not listed in the block.
   The "Needs the owner" list retires, and the current items stay inside
   `lanes-status` until each is filed as a decision. The former "Lane run: owner
   items" issue is closed and is not written to again.
6. **Decisions.** While the local overlay's `decision-schedule` flag is on, the
   kore-agents timer (`kore-decision-schedule.timer`, #3269) owns these three
   commands: it runs `decision schedule`, hourly. Skip the rest of this step then,
   and never run the commands by hand beside it, since two drivers would close and
   label the same decisions. With the flag off, which is the default, this step
   runs them. After step 5's write to #1923, run the three decision commands
   from the main checkout, in this order, each with no flags: `H decision answer`,
   then `H decision inbox`, then `H decision default` (read each command's
   `--help` for its flags before you change how it runs). Append each command's
   output to the coordinator's lane log, and name that log's path at the head of
   the block. The path is kept on kore-agents; this repository does not hold it.
   - **A command fails** (exit 1): log the command name, its exit code and the
     message it printed, which is its cause. Then the loop continues with the next
     command, then step 7 and the rest of the pass. One failure never stops it.
   - **`decision default` audits until the owner activates
     `decision-default-on-silence`.** With that flag or `decision-two-way-check`
     off, it posts one sender-lined comment per due decision, records
     `decision.defaulted` with the audit flag, and closes and relabels nothing.
     Only `harness flag activate` turns a flag on, after the owner's act; the
     coordinator never does.
7. **Docker.** After every 3 live runs, run `kore local stop` (data kept) before
   the next one.
8. **End.** When all ten lanes have reported DONE and no `live-proof` ticket is
   runnable: post the final summary in the `lanes-status` block of #1923, close
   your own panes, and stop.
