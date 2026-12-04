---
status: active
summary: Accepted 2026-12-01. Work the open backlog in tiers ranked from docs/domains/ranking.yaml (value times two when urgent), labelled tier:0 to tier:4 on GitHub, then the backlog tiers tier:5 to tier:10 added 2026-12-02; every other open ticket is paused, and plan 18's lanes are on hold until the tiers clear.
last-verified: 2026-12-03
---

# Capability Tiers Plan

## Purpose

On 2026-12-01 the backlog held 320 open issues across 16 domains, five dormant
domains and the factory. About 120 were paused or held behind `horizon:then`,
and the plan 18 lanes worked whatever their product's queue offered, so the
capabilities the owner ranked highest were not the ones moving.

This plan puts the plan 18 lanes on hold and works the backlog by tier. A tier
is a set of capabilities with the same computed priority: each capability's
value in [`docs/domains/ranking.yaml`](../../docs/domains/ranking.yaml),
doubled when its time criticality is urgent (`tools/harness/src/plan/ranking.ts`).
The owner agreed the tiering on 2026-12-01.

## Who Does What

- The lead is one `product-lead` session on kore-agents. This plan calls that
  session "the lead".
- The writer changes files for one item, in its own worktree, and opens one
  pull request.
- The judge approves and merges one pull request, or sends it back.
- The researcher and the challengers do the steps of the owner-item route.
- The advisor decides each question that is not in a reserved category.
- The live runner is one session on kore-agents. The live runner does live runs
  only, one at a time ([ADR 0194, refinement of
  2026-12-01](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)).
- The owner answers only the one-way doors that #1923 lists. Only the owner
  activates a flag.
- `.claude/agents/challenger.md`, rule 1, defines a one-way door and a two-way
  door.

Start the lead from the repository root with this command.

```sh
hc run --bg --name plan19-lead --cwd "$PWD" env KORE_ROLE=product-lead KORE_AGENT=plan19-lead KORE_MODEL=claude-sonnet-5-5 CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000 claude --agent product-lead --model claude-sonnet-5-5 --effort high 'Work plan 19 (infra/plans/19-capability-tiers.md) across all products.'
```

The start command sets the auto-compact window to 150000 tokens. The value
is an absolute token count. This value overrides `/autocompact`, `--autocompact` and
`autoCompactWindow`.

### Overrides of the `product-lead` definition

- This plan overrides product-lead rule 1. The lead leads each product that has
  a tier ticket.
- Before you write the brief of a writer, read the CHARTER, GLOSSARY and
  CAPABILITIES files of the product that the item's `product-<slug>` label
  names.
- Each writer changes only the code of the item's product. File a request for
  a change to the code of another product, as product-lead rule 1 says.
- This plan overrides the `hc run` example in product-lead rule 3. Start each
  writer, researcher, challenger, advisor and judge with `session spawn`.
- This plan overrides product-lead rule 6. Do not run `judge merge`. Only the
  judge runs `judge merge` (`judge.md`, rule 3).
- Each other product-lead rule applies.

## The Rules

### Context window

- Each session that the lead starts through `harness session spawn` runs with
  `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000`. This rule applies to each writer,
  judge, researcher, challenger and advisor.
- `session spawn` does not pass this value yet. See "Follow-ups outside this
  plan". Until `session spawn` passes the value, export
  `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000` in the lead's own environment.
- A session that the lead starts gets the value only when hc passes the
  environment of the lead to that session. No one checked whether hc does this.

### Plan and labels

- Plan 19 is the lead's plan.
- Pass `--plan 19` to each `plan` command.
- Plan 20 is closed (owner, 2026-12-03). The open plan 20 tickets #2947 and
  #3076 are not plan 19 work unless the owner gives them a tier.
- A tier ticket is a ticket with a label from `tier:0` to `tier:10`. Each tier
  ticket carries exactly one such label.
- Each other open ticket carries `paused`. The exception is #1923, the owner's
  decision inbox.
- A tier ticket carries neither `paused` nor `horizon:then`.
- Only the owner re-tiers a ticket. To re-tier a ticket is to change its tier.
  To give a first tier to an existing `paused` ticket is also a re-tier.
- To give a tier to a new split, follow-up or blocker ticket of a tier ticket
  is not a re-tier. "New tickets and specs" gives this rule to the lead.

### Comments

- Put a sender line first in each comment that the lead posts. Put a sender
  line first in each issue body that the lead creates.
- The sender line is `sender: product-lead <session> (<command>)`.
- `<session>` is the `KORE_AGENT` value of the lead, `plan19-lead`.
- `<command>` is the `gh` command that writes the text, such as
  `gh issue comment`.
- Each comment text that this plan gives goes below the sender line.

### Queue order

- Tier 0 is the highest tier. Take the first free item of the highest tier
  that has a free item. A free item is an item that passes item step 1.
- The recompute sorted each queue by wave, then by issue number. Keep that order.
- Start a writer only for an item in a numbered queue.
- Skip an item when `gh issue view <n> --json state --jq .state` prints
  `CLOSED`.
- When an open pull request references the item, start no writer. Run item
  step 5 on that pull request.
- Never stop the queue for one item.

### Items that are not agent work

An item is not agent work when one of these is true:

- The item carries `ready-for-human`, `needs-info`, `shape:live-proof` or
  `live-proof`.
- The item has an assignee.
- The item has an owner wait. An owner wait is a last comment that says
  "parked for the owner" or "waits on the owner", or that asks the owner a
  question.

Route each such item.

- Send each item that needs a person to the owner-item route. Comment
  `routed to owner items (plan 19)` on the item.
- Send each item that needs a live run to the live runner. Comment
  `routed to the live runner (plan 19)` on the item.
- The next recompute moves each routed item to the matching list.

### When the next item cannot start

Read the native blockers of the item with the command below. A native blocker
is an issue that a GitHub blocked-by edge names. Then read the body of the
item.

```sh
gh api repos/corekraft/kore/issues/<n>/dependencies/blocked_by --jq '[.[].number]'
```

- When a blocker #m blocks the item: if the blocked-by edge to #m is missing,
  add the edge with the command below. Then comment
  `blocked by #m (plan 19)` on the item.

```sh
gh api -X POST repos/corekraft/kore/issues/<n>/dependencies/blocked_by -F issue_id="$(gh api repos/corekraft/kore/issues/<m> --jq .id)"
```

- When the item has an owner wait or needs a live run: route the item as
  "Items that are not agent work" says.
- When a blocker #m of the item carries a higher tier number `<k>`: comment
  `tier check: blocker #m is tier:<k> (plan 19)` on the item. Do not change
  the tier label.
- Then take the next item.

### Send-backs

After each send-back, run this command.

```sh
node skills/bin/harness.mjs queue escalate <pr> --check
```

- After the second send-back, run `queue escalate <pr>`. Start the writer with
  the spawn line that the command prints.
- After the third send-back, close the writer terminal that you started.
  Comment `stopped after three send-backs (plan 19)`. Take the next item.

### Done

An item is done for the queue when one of these is true:

- The pull request is merged.
- The pull request is approved and handed to `harness queue merge`.
- The decision is recorded.
- The item is parked, with the reason in a comment.

An issue is done when `gh issue view <n> --json state --jq .state` prints
`CLOSED`.

Park a pull request that needs a live run before merge. Add the `live-proof`
label to the item, as in live step 1. Put a comment on the pull request that
names the item. Run item step 6
after the runner records the outcome. A cluster-facing
`no-behaviour-change` pull request needs a live run before merge.

### New tickets and specs

- Give a tier label to each new ticket that is a split, a follow-up or a
  blocker of a tier ticket. Use the highest tier of the tier tickets that the
  new ticket relates to. A relation is `Refs #n`, a sub-issue link or a
  blocked-by edge.
- Add `paused` to each other new ticket. Add a comment on #1923 that names the
  ticket. Never edit the body of #1923.
- A child of a spec or concept is a GitHub sub-issue of that spec or concept.
- Close a spec or concept when each sub-issue is closed and each live-proof
  sub-issue has a recorded outcome. List the sub-issues in the closing
  comment.
- Close a concept that a spec replaced. Name the spec in the closing comment.

### Plan 18 and AGENTS.md

- Plan 18 is on hold. The frontmatter of plan 18 stays `status: active`,
  because the status of a plan is only `active` or `done`.
- Plan 18 rules apply where this plan says nothing. The tiers set the order of
  the work, not the plan 18 lanes.
- An open plan 18 pull request for a tier ticket becomes the pull request of
  that ticket.
- Make an open plan 18 pull request for a `paused` ticket a draft. Comment
  `held by plan 19` on that pull request. Close no open plan 18 pull request.
- AGENTS.md applies unchanged.

## How to Run One Item

Run these steps for each item of a numbered queue, in order. The default task
is: deliver the acceptance criteria of the issue. A queue entry states each
difference from the default task.

**Item step 1: Check the item.**

- Start when: the item is the first free item of the highest tier.
- Do: run the three commands.

  ```sh
  gh api repos/corekraft/kore/issues/<n>/dependencies/blocked_by --jq 'map(select(.state=="open"))|length'
  gh issue view <n> --json state,labels,assignees,comments --jq '{state,labels:[.labels[].name],assignees:[.assignees[].login],last:(.comments[-1].body // "")}'
  gh pr list --state open --json number,body --jq '[.[]|select((.body // "")|test("(Refs|Closes) #<n>\\b"))|.number]'
  ```

- Done when: the first command prints `0`. The second command shows `OPEN`, no
  assignee and no owner wait. The second command shows no label from "Items
  that are not agent work". The third command prints `[]`.
- If not: apply "When the next item cannot start". An owner wait that the
  comment of item step 3 answers does not fail this step.

**Item step 2: Check the host.**

- Start when: item step 1 is done. No writer that you started is running.
  Fewer than two pull requests from your writers are open. An open pull
  request that changes this plan counts as one of these two.
- Do: run these three commands in this order.

  ```sh
  git pull --ff-only
  mise run harness-build
  cat /proc/loadavg
  ```

- Done when: `git pull --ff-only` exits `0`. `mise run harness-build` exits
  `0`. The first number that `cat /proc/loadavg` prints is 8 or less.
- If not: start no writer. When a writer that you started is running, run
  `hc wait <terminal>` on that writer. The wait has no fixed duration. Then run
  item step 2 again.

**Item step 3: Comment, when the queue entry gives a comment.**

- Start when: item step 2 is done.
- Do: post the comment. Put your sender line first in the comment.

  ```sh
  gh issue comment <n> --body 'sender: product-lead <session> (gh issue comment)

  <comment>'
  ```

- Done when: `gh issue view <n> --json comments --jq '.comments[-1].body'`
  prints your comment.
- If not: run the command once more. On a second failure, take the next item.

**Item step 4: Start the writer.**

- Start when: item steps 1 to 3 are done.
- Do: start the writer. Put no single quote inside the brief.

  ```sh
  node skills/bin/harness.mjs session spawn --role writer --worktree --idea <n> --name issue-<n>-<word> --brief '<brief>'
  ```

  `<word>` is one short word that you choose for the item. Build the brief
  from the template below.

  - `<name>` is the session name, `issue-<n>-<word>`.
  - `<task>` is the default task and each difference that the queue entry
    states.
  - `<pattern>` is the value of the `Safety pattern:` line of the pull
    request. Use the pattern that the queue entry names. When the queue entry
    names no pattern, use the pattern that the pull request declares.

  ```sh
  Work #<n> (plan 19). <task>
  Skills: <skill>.
  Run each harness command as node skills/bin/harness.mjs from your worktree root.
  Declare the safety pattern <pattern>. Link the issue with <Refs or --closes>.
  Write your report to .kore/report/<name>.md with the Write tool.
  As your last action, run: node skills/bin/harness.mjs session report --outcome <done or blocked> --file .kore/report/<name>.md
  ```

  For `<skill>`, use `write-adr` for an item that writes an ADR. Otherwise use
  `test-driven-development`.
  Use `--closes` only when the pull request delivers each acceptance criterion
  and no criterion needs a live run. Otherwise use `Refs`.
  Then run `node skills/bin/harness.mjs session wait issue-<n>-<word>` in the
  background.

- Done when: `session wait` prints `done`, and the report names a pull request.
- If not: when the spawn fails, fix the cause that the error names. Then run
  the spawn command once more. When the report says `blocked`, apply "When the next item cannot
  start".

**Item step 5: Get the review and the full run.**

- Start when: the writer reported `done`.
- Do: run the principles review. Then run `queue merge`. The queue merge starts
  `full.yml` for the head of the pull request.

  ```sh
  node skills/bin/harness.mjs review run <pr>
  node skills/bin/harness.mjs queue merge
  ```

  Read the run with this command. `<sha>` is the head commit of the pull
  request.

  ```sh
  gh run list --workflow full.yml --commit <sha> --json status,conclusion
  ```

- Done when: `review run` prints no violation. The `gh run list` command prints
  `completed` and `success`.
- If not: send a finding or the name of the failing job to the writer with
  `session send`. When the writer terminal is closed, start a new writer.

**Item step 6: Get the judge.**

- Start when: item step 5 is done.
- Do: start a judge. Read the report of each terminal that you started. Then
  close each terminal whose report you read.

  ```sh
  node skills/bin/harness.mjs session spawn --role judge --name pr<pr>-judge --pr <pr> --idea <n> --brief 'Judge pull request #<pr>.'
  ```

- Done when: `gh pr view <pr> --json state --jq .state` prints `MERGED`.
- If not: for a send-back, apply "Send-backs". When `queue merge` updated the
  branch from `main`, the approval is no longer valid. In that case, run item
  step 5 again. After item step 5, start a new judge. For a pull request that is approved on its current
  head and stays open, run `queue merge` again.

**Item step 7: Close the issue.**

- Start when: item step 6 is done.
- Do: run `gh issue view <n> --json state --jq .state`. When the output is
  `OPEN`, check each acceptance criterion on `main`.
  When each criterion is true on `main`, close the issue.

  ```sh
  gh issue close <n> --comment 'sender: product-lead <session> (gh issue close)

  Delivered by #<pr>.'
  ```

- Done when: `gh issue view <n> --json state --jq .state` prints `CLOSED`.
- If not: name the failing criterion in a comment on the issue. Leave the
  issue open. The next recompute puts the item in a queue again. When a
  criterion needs a live run, keep the issue open.

## The Owner-Item Route

Use the route for each item in an Owner items list. Use the route also for each
`shape:decision` queue item with no recorded decision. A `shape:decision` item
that has a recorded decision is build work. For the change that the decision
names, run `queue merge` on the approved pull request. Only the judge merges
(the override of product-lead rule 6). Start no brief for a flag activation (`researcher.md`, rule 6).

**Route step 1: Get a brief.**

- Start when: the item has no usable brief. A usable brief is a brief that
  `harness decision inbox` lists with no missing fields.
- Do: run `date -u +%Y-%m-%dT%H:%M:%SZ`. Keep the output as `<start>`. Then
  start a researcher. `<word>` is one short word that you choose for the item.

  ```sh
  node skills/bin/harness.mjs session spawn --role researcher --name <word>-brief --idea <n> --brief 'Write one decision brief for #<n>. Post the brief with decision post brief.'
  ```

- Done when:
  `gh issue list --state all --label shape:decision --search '<n> in:body created:>=<start>' --json number,title`
  prints the new brief.
- If not: run `session wait <word>-brief` and read the output. Comment the
  cause on the item. Then take the next item.

**Route step 2: Test the brief.**

- Start when: a brief exists.
- Do: start two challengers. Each challenger runs a model that differs from the
  researcher model. One challenger is outside the product. `<brief>` is the
  issue number of the brief.

  ```sh
  node skills/bin/harness.mjs session spawn --role challenger --name <word>-in --idea <brief> --brief 'Test brief #<brief>. Post your verdict with decision post verdict.'
  node skills/bin/harness.mjs session spawn --role challenger --name <word>-out --idea <brief> --brief 'Test brief #<brief> from outside the product. Post your verdict with decision post verdict --outside-product.'
  ```

- Done when: this command prints `2` or more.

  ```sh
  gh issue view <brief> --json comments --jq '[.comments[].body|select(startswith("sender: challenger "))]|length'
  ```

- If not: start the missing challenger once more. On a second failure, comment
  the cause on the brief.

**Route step 3: Make a one-way door two-way.**

- Start when: a verdict says one-way.
- Do: start a second researcher. Then run route step 2 on the new brief.

  ```sh
  node skills/bin/harness.mjs session spawn --role researcher --name <word>-redo --idea <n> --brief 'Make brief #<brief> a two-way door. Post the new brief with decision post brief.'
  ```

- Done when: the command below prints `["two-way","two-way"]` for the new
  brief. `<new>` is the issue number of the new brief. The step is done also
  when `session wait <word>-redo` reports that no two-way form exists.

  ```sh
  gh issue view <new> --json comments --jq '[.comments[].body|capture("\"door\":\"(?<d>[a-z-]+)\"").d]'
  ```

- If not: treat the brief as a one-way door. Go to route step 5.

**Route step 4: Record a two-way door.**

- Start when: each verdict says two-way.
- Do: start an advisor on the brief with the command below. The advisor
  records the decision with `decision make`.
  `decision-default-on-silence` is on in local. Thus `decision default` closes
  a due two-way decision on its recommendation after 24 hours of owner silence.

  ```sh
  node skills/bin/harness.mjs session spawn --role advisor --name <word>-advisor --idea <brief> --brief 'Decide brief #<brief>. Record the decision with decision make.'
  ```

- Done when: this command prints `1` or more.

  ```sh
  gh issue view <brief> --json comments --jq '[.comments[].body|select(startswith("sender: advisor ") and contains("(decision make)"))]|length'
  ```

- If not: when `decision make` refuses because the category is reserved, go to
  route step 5.

**Route step 5: List a one-way door for the owner.**

- Start when: the brief stays a one-way door, or the category is reserved.
- Do: run `node skills/bin/harness.mjs decision inbox`. After the owner
  replies, run `node skills/bin/harness.mjs decision answer`.
- Done when: `gh issue view 1923 --json body --jq .body` lists the brief. After
  the reply, `gh issue view <brief> --json state --jq .state` prints `CLOSED`.
- If not: read the error of the command. Comment the cause on the brief.

## Live Runs

The lead starts no live runner and does no live run (product-lead rule 8).
The owner starts the live runner. The runner terminal is `plan19-runner`. The
runner has no recorded start command yet (see "Follow-ups outside this plan").
Until kore-vps accepts deploys (#1404), the runner works on kore-agents. A run
that needs kore-vps waits on #1404. The runner skips that run.

**Live step 1: Queue a run.**

- Start when: a flag or pull request needs a live run.
- Do: for a flag, run `node skills/bin/harness.mjs proof rehearse <flag> --test '<test>'`
  at the head commit. `<test>` is the flag test that the acceptance criteria
  name. When the acceptance criteria name no test, queue nothing. Comment the
  gap on the item.
  For a pull request with no flag, run no rehearsal. Then post the comment below
  on the item. Add the `live-proof` label to the item.

  ```sh
  gh issue comment <n> --body 'sender: product-lead <session> (gh issue comment)

  Live run queued (plan 19).
  Environment: <environment>
  Context: <context>
  Command: <command>
  Head: <sha>
  Flag or pull request: <flag or #pr>'
  gh issue edit <n> --add-label live-proof
  ```

- `<environment>` is `local`. When the acceptance criteria name `kore-vps`,
  `<environment>` is `vps`.
- `<context>` is the `kubeContext` value in
  `infra/environments/<environment>/environment.yaml`.
- `<command>` is the live run command that the acceptance criteria name.
- `<sha>` is the head commit. For a flag, `<sha>` is the commit of the
  rehearsal. For a pull request with no flag, `<sha>` is the head commit of
  the pull request.
- Done when:
  `gh issue view <n> --json labels,comments --jq '{labels:[.labels[].name],last:.comments[-1].body}'`
  shows `live-proof` and the five lines.
- If not: when the rehearsal fails, queue nothing. Send the failure to a writer.
  When the acceptance criteria name no command, queue nothing. Comment the gap
  on the item.

**Live step 2: Wait for the outcome.**

- Start when: the item carries `live-proof`.
- Do: leave the run to the runner. The runner takes the oldest `live-proof`
  item of the highest tier. The runner records the outcome with
  `harness outcome record` and removes the label.
- Done when:
  `gh issue view <n> --json labels,comments --jq '{labels:[.labels[].name],last:.comments[-1].body}'`
  shows no `live-proof`, and the last comment names the outcome.
- If not: when `hc ls` shows no live runner terminal, post one comment on
  #1923. The comment names each queued item. Post no second comment for the same
  items. Take the next item.

## Recompute

**Recompute step 1: Collect the facts.**

- Start when: an owner item closed, or a live-run item closed. When neither
  closed, run at most one recompute each day.
- Do: read the body of each tier ticket. For each blocker that the body names,
  add a blocked-by edge. Then run the two commands below. Run the second
  command once for each tier `<k>` from 0 to 10.

  ```sh
  node skills/bin/harness.mjs plan graph-check --all
  gh issue list --label tier:<k> --state open --limit 500 --json number,title,labels,assignees
  ```

- Done when: each command exits `0`. You have one list for each tier from 0 to 10.
- If not: run the failed command once more. On a second failure, stop the
  recompute.

**Recompute step 2: Update the queues in one pull request.**

- Start when: recompute step 1 is done, and fewer than two pull requests of
  your writers are open. An open pull request that changes this plan counts as
  one of these two.
- Do: start one writer on branch `plan19-recompute-<date>` as in item step 4.
  `<date>` is the date in UTC, in the form YYYY-MM-DD.
  Put the new lists in the brief.
  Tell the writer to run `plan tick` and `plan next` with `--plan 19`.
  Tell the writer to pass `--run 'git diff --stat origin/main...HEAD'`.
  Tell the writer to run no local kb-check.
  Then run item steps 5 and 6.
- Done when: `gh pr view <pr> --json state --jq .state` prints `MERGED`.
- If not: apply "Send-backs". Between recomputes, work from this file and `gh`,
  never from memory.

## Frontier for One Agent

Computed on 2026-12-01 from each ticket's open native blockers and the
blockers its body names, read by three Haiku readers, and checked by an
adversarial review. A wave is a dependency level: every item in wave n has its
blockers in earlier waves or earlier tiers. A blocker in a lower tier was
moved up to its dependent's tier, so no tier waits on a later one: #1554,
#1557, #1583, #1594, #1634, #1673, #2706, #2712, #2713 and #2714 to tier 1;
#1500, #1506, #1537, #1538 and #1542 to tier 2; #1642 to tier 3.

The lists below were re-derived from GitHub on 2026-12-03.
A `(wave n)` tag records the 2026-12-01 level of an item.
A queue keeps the earlier order of each item that stays.
A queue lists each added item last, in issue number order.

This plan does not follow one edge. Run route step 1 for that edge.

- #1599 (service secrets, tier 1) is natively blocked by #1653.
- #1653 waits on the external-path proof #1651 and on the domain purchase.
- While the edge stays, #1599 waits on the purchase.

### Tier 0 queue

No open issue carries `tier:0` on 2026-12-03.
Check with `gh issue list --label tier:0 --state open --json number --jq length`.
The output `0` means tier 0 holds no work. Another output means: take that item first.

### Tier 1 queue

1. #2543 (wave 0): decision: how platform alerts reach the one contact point (ADR 0182 and the Prometheus rule file)
   - Comment (item step 3):
     `#3074 recorded option (a) on 2026-12-03. #2543 is build work.`
   - Task: ADR 0182 is already accepted. Do not decide ADR 0182 again.
   - Task: add a dated refinement to ADR 0177 that records option (a) of #3074.
     The file is `docs/domains/signals-alerts/decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md`.
     Do not use the `docs/decisions/` path that #2543 names.
   - Option (a): the five collector rules and the two disk rules become
     Grafana-managed rules. Prometheus keeps only recording rules.
   - Task: in the ADR 0177 refinement, name #3074 as the separate brief that
     ADR 0182's Consequences wait for.
   - Task: add the external-dns and certificate alerts to
     `docs/domains/signals-alerts/CAPABILITIES.md` with `decided-by: [182]`.
   - ADR 0193 lets a capability enter the file when the capability is decided.
     In `CAPABILITIES.md`, change the sentence "They enter this list once a live
     proof is recorded" so that it agrees with ADR 0193.
   - Task: close or restate the open question on Prometheus alerting rules in
     `docs/domains/signals-alerts/CHARTER.md`.
   - Check: `node skills/bin/harness.mjs capability status --check` exits `0`.
     If the check fails, the writer reports `blocked`.
   - Skill `write-adr`. Pattern `no-behaviour-change`. Link with
     `--closes 2543`.
   - After the merge, file the follow-up ticket with `gh issue create`.
   - Title:
     `Signals: move the collector and disk alert rules to Grafana-managed rules`.
   - Labels: `shape:impl`, `product-signals-alerts`, `tier:1`,
     `ready-for-agent`.
   - Body: `Refs #2543`. The collector rules go behind a new off flag. The disk
     rules go behind `prometheus-disk-alerts`.
   - The follow-up is done when
     `gh issue list --search 'Grafana-managed rules in:title' --json number`
     prints it.
2. #2544 (wave 0): decision: raise a notify-only alert from an event that is not a metric series, on the one path
   - Comment (item step 3):
     `#3078 (option F) and #3075 (option A) are recorded. #2544 is build work.`
   - Add to the comment: `The pull request records both options.`
   - Task: add a dated refinement to ADR 0177 for option F of #3078. A verdict
     is a named ConfigMap, and a notify-only rule reads its age.
   - Task: add a new ADR in `docs/domains/signals-alerts/decisions` for option
     A of #3075. One shared push target takes pushed events, with no second
     contact point.
   - Task: meet the contract and capability criteria of #2544 in the same pull
     request.
   - Skill `write-adr`. Pattern `no-behaviour-change`. Link with `Refs #2544`.
   - After the merge, post one comment on #1530 and one comment on #2067. Each
     comment names the option (F of #3078 or A of #3075) that serves that issue.
   - File one follow-up ticket for each in-repository build that #3078 and
     #3075 name. Each body holds `Refs #2544`.
   - The follow-ups are done when
     `gh issue list --state all --search '"Refs #2544" in:body created:>=2026-12-03T20:00:00Z' --json number`
     prints them.
   - Then run item step 7.

- Owner items, to the researcher and challenger:
  - #1565: the owner reviews PR #2134. #1565 carries `ready-for-human`.
  - #1566: the researcher files a brief first, because `graph-check` reports 9
    missing fields.
  - #1588: the owner reviews PR #2147. Close #1588 only after that review.
  - #1594 (blocked by #1595): the researcher files a brief first, because
    `graph-check` reports 9 missing fields.
  - #3167: the body holds an open Question. #3167 blocks #1562.
- Live runs, to the live runner:
  - #1504
  - #1534 (blocked by #1524, #1562)
  - #1567
  - #1580 (blocked by #1524, #1565, #1568, #1571, #1572, #1578, #1586, #1587)
  - #1581 (blocked by #1567, #1573, #1579, #1580, #1588)
  - #1841: PR #1965 merged on 2026-12-03, and the local proof is still owed.
  - #2233
- Blocked builds, join the queue when their blocker closes:
  - #1524 (blocked by #1571)
  - #1530 (blocked by #1524, #2544)
  - #1554 (blocked by #1571)
  - #1557 (blocked by #1554)
  - #1562 (blocked by #1571, #3167)
  - #1568 (blocked by #1565)
  - #1571 (blocked by #2495)
  - #1572 (blocked by #1571)
  - #1573 (blocked by #1572)
  - #1575 (blocked by #1568)
  - #1576 (blocked by #1575)
  - #1577 (blocked by #1576)
  - #1578 (blocked by #1571, #1577)
  - #1579 (blocked by #1577, #1586)
  - #1583 (blocked by #1554)
  - #1586 (blocked by #1571, #1657, #2506)
  - #1587 (blocked by #1586)
  - #1595 (blocked by #1557)
  - #1599 (blocked by #1583, #1595, #1653)
  - #1601 (blocked by #1595)
  - #1636 (blocked by #1554, #1586, #2705, #2706, #3170)
  - #2495 (blocked by #3178)
  - #2499 (body names #1580, #1581 and an `app-delivery` soak; no native edge)
  - #2506 (blocked by #3178)
  - #2705 (blocked by #3109)
  - #2706 (blocked by #3113)
  - #2737 (blocked by #3169)
  - #2879 (blocked by #3186)
  - #3113 (blocked by #3170)
  - #3158 (blocked by #3183)
  - #3170 (blocked by #1554)
- Done for the queue, still open (start no writer):
  - #2494: PR #3085 merged. #1580 records the owed proof.
  - #2502: PR #3106 merged. #1580 records the owed proof.
  - #3137: PR #3156 merged. Run `gh pr checks 3181`.
    When the three `integration` checks pass, run item step 7. Otherwise
    comment the failing check.
- Specs and concepts, closed by the lead: #1489, #1510, #1527, #1561

### Tier 2 queue

1. #2725 (wave 0): Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag (for #1605)
2. #1663 (wave 2): Verify a restore every week without a person, with a canary database and a drill-only identity
3. #1665 (wave 2): Tell the owner when a backup fails or goes missing, notify-only
4. #2718 (wave 2): Capability request: refuse a rollout that changes a database or OpenBao unless it is restorable, for #1655
5. #3190 (added 2026-12-03): Delivery loop: schedule the daily stage-ledger
   copy on kore-agents
6. #3201 (added 2026-12-03): Data protection: hand the backup job's inputs to
   platform-config

- Owner items, to the researcher and challenger:
  - #2535: decision D2 on #2534 (where drill evidence is stored) has no brief.
    The researcher files the brief.
  - #2715 (blocked by #3202): the body also says the item waits until the owner
    ranks Data services.
- Live runs, to the live runner:
  - #1500 (blocked by #1537)
  - #1542
  - #1603 (blocked by #1594, #1595, #1599, #1601)
  - #1671 (blocked by #1644, #1647, #1649, #1650, #1668, #2535)
  - #1672 (blocked by #1506, #1659, #1660, #1662, #1668, #1671)
  - #2536 (blocked by #1671, #1672)
- Blocked builds, join the queue when their blocker closes:
  - #1506 (blocked by #1500, #1538)
  - #1537 (blocked by #1542)
  - #1538 (blocked by #1537)
  - #1546 (blocked by #1623)
  - #1605 (blocked by #1595, #1644, #2725, #2726)
  - #1644 (blocked by #2715, #2716)
  - #1647 (blocked by #1644)
  - #1649 (blocked by #3192)
  - #1654 (blocked by #3194)
  - #1655 (blocked by #2718, #3195)
  - #1657 (blocked by #3192)
  - #1658 (blocked by #2719, #2720)
  - #1659 (blocked by #2569)
  - #1660 (blocked by #3192)
  - #1662 (blocked by #3194)
  - #1668 (blocked by #1506)
  - #1670 (blocked by #1546)
  - #2569 (blocked by #1595)
  - #2716 (blocked by #2715, #3200, #3201)
  - #2720 (blocked by #1649)
  - #2726 (body names the Secrets ADR that #2725 writes; no native edge)
  - #3192 (blocked by #3183)
  - #3194 (blocked by #3199)
  - #3195 (blocked by #3199)
  - #3200 (blocked by #2715). Before you start its writer, read the comment of
    2026-12-03 on #3200.
- Done for the queue, still open (start no writer):
  - #2719: PR #3204 merged. The comment of 2026-12-03 holds #2719 open until a
    live proof.
  - #1650: PR #2150 merged, and #1638, #1643 and #2534 are closed. Run item step 7. A failing criterion goes in a comment.
- Specs and concepts, closed by the lead: #1481, #1610

### Tier 3 queue

1. #1623 (wave 0): Refine ADR 0042 and ADR 0142 for the run-time domain, one zone and ACME
2. #2702 (wave 0): Host and node: publish the port table and host addresses the vps overlay check reads (for #1632)
3. #2703 (wave 0): Name serving: vps Gateway node ports match the port table, and external-gateway refuses without host addresses (for #1632)
4. #2704 (wave 0): Names and certificates: platform-dns on vps refuses before any change without host addresses (for #1632)
5. #2708 (wave 0): Expose certificate and DNS facts per hostname for the status chain: the names-certificates part of #1646
6. #2739 (wave 0): carve out platform-config gateway templates for name serving
7. #2740 (wave 0): carve out hostname tests for name serving
8. #2741 (wave 0): carve out readiness-gateway for name serving

- Owner items, to the researcher and challenger:
  - #1404: assigned to the owner. See the graph fix below.
  - #1628: carries `ready-for-human`.
- Live runs, to the live runner:
  - #1624
  - #1625 (blocked by #1624)
  - #1648 (blocked by #1628, #1632, #1636, #1642, #1645)
  - #1651 (blocked by #1640, #1646, #1648)
  - #1998: PR #2084 merged, and the kore-vps proof is still owed.
- Blocked builds, join the queue when their blocker closes:
  - #1626 (blocked by #1546, #1588)
  - #1632 (blocked by #1628, #2702, #2703, #2704)
  - #1640 (blocked by #1636)
  - #1642 (blocked by #1636)
  - #1645 (blocked by #1628, #1632)
  - #1646 (blocked by #1636, #1647, #2707, #2708)
  - #1653 (blocked by #1651, #1658)
  - #1675 (blocked by #1651)
  - #1678 (blocked by #1624)
  - #2707 (blocked by #1647)
- Parked until the owner buys the domain:
  - #1622
  - #2067
- Done for the queue, still open (start no writer):
  - #2509: PR #3051 merged. `docs/domains/mesh-security/CAPABILITIES.md` lists
    `gateway-scrape-bypass`. Run item step 7.
  - #2554: `docs/domains/names-certificates/CHARTER.md` says the charter
    answers #2554. Run item step 7. A failing criterion goes in a comment.
- Specs and concepts, closed by the lead: #1482, #1483,
  #1611, #1612

### Tier 4 queue

1. #2700 (wave 0): Host and node: kernel reboot playbook with its window (for #1539)
2. #2701 (wave 0): Factory delivery loop: stop and restart the delivery tick and agent panes around a host reboot (for #1539)
3. #2532 (moved from Owner items): Resolve host-node owner actions #1500 and
   #1542
   - The lead does #2532 itself, because #2532 changes issues only. Start no
     writer.
   - Done when
     `node skills/bin/harness.mjs plan graph-check --all | grep -cE '^owner-action #(1500|1542):'`
     prints `0`.

- Live runs, to the live runner:
  - #1238
  - #1516: PR #2006 merged, and the vps run is still owed.
  - #1544
  - #1545 (blocked by #1539, #1544)
  - #1559 (blocked by #1554, #1557, #1582)
- Blocked builds, join the queue when their blocker closes:
  - #1240 (blocked by #1233)
  - #1539 (blocked by #1538, #2700, #2701)
  - #1582 (blocked by #1554, #1557, #1595)
  - #2944 (blocked by #1238, #1559, #2509)
- Not agent work:
  - #2947: assigned to the owner.
- Specs and concepts, closed by the lead: #1511

### Backlog Tiers 5 to 10

Added 2026-12-02 on the owner's instruction, from a triage of the 141 open
tickets that had no tier. Re-derived from GitHub on 2026-12-03: each numbered
item names one ticket, in the 2026-12-02 order.

Run these tiers as tiers 0 to 4.
A blocked item joins its queue at the recompute after its blocker closes.

#### Tier 5 queue: merge path and local reliability (unscored)

1. #2049: judge precheck refuses an existing off flag
2. #2050: judge merge does not require being up to date with main
3. #2656: a stale harness bundle on kore-agents refuses approved pull requests
4. #2484: precheck cannot read a diff over 300 files
5. #2088: principles-review panes stop without a report
   - PR #3160 merged, and a comment of 2026-12-03 reports the failure again.
6. #2052: kore local up leaves flag-off resources behind
7. #1701: print failing pod logs before a platform rollback
8. #2877: rewrite an open pull request's summary through the tool
9. #2215: file the two evidence guardrails as one request batch
   - The lead does #2215 itself, because #2215 changes no file. Start no
     writer.
   - Start only when the audit gate in the body is met.
   - Done when `gh issue view 1923 --json body --jq .body` lists both
     guardrails in one batch.

- Owner items, to the researcher and challenger:
  - #2217 (blocked by #2215): the owner approved on 2026-11-30. The approval
    takes effect when #2215 has its result.
  - #2274 (blocked by #2273): the owner approved on 2026-11-30. Local already
    declares `decision-two-way-check` true.
  - #2276 (blocked by #2274, #2275): the owner approved on 2026-11-30.
- The lead runs no activation and starts no brief for one (product-lead rule
  7).
- Live runs, to the live runner:
  - #2037
  - #2273
  - #2275
- Not agent work:
  - #1988: carries `needs-info`.
  - #2182: carries `ready-for-human`.

#### Tier 6 queue: ship-an-app extensions (score 26)

1. #2004: PodDisruptionBudget and replica audit
2. #1158: SLO rules ADR (ADR 0177 decides where the rules live)
3. #1159: promtool-test the existing service alert rules
4. #1237: add the service-probes chart
5. #2621: static frontend outside the cluster
6. #2023: goal check records an outcome

- Owner items, to the researcher and challenger:
  - #2620
  - #2622: BFF sign-in ADR.
- Live runs, to the live runner:
  - #1157 (blocked by #1156)
  - #1162 (blocked by #1161)
  - #1244 (blocked by #1243)
- Blocked builds, join the queue when their blocker closes:
  - #1152 (after #1568, per the 2026-12-02 order; no native edge)
  - #1154 (blocked by #1152)
  - #1155 (blocked by #1152)
  - #1153 (blocked by #1152)
  - #1156 (blocked by #1153, #1155)
  - #1160 (blocked by #1158)
  - #1161 (blocked by #1158, #1159, #1160)
  - #1243 (blocked by #1237)
  - #1245 (blocked by #1243)
- Specs and concepts, closed by the lead: #1149, #1150, #1230

#### Tier 7 queue: rebuild the box (score 8)

1. #1953: refuse a Helm rollback of an app release that Argo CD owns

- Live runs, to the live runner:
  - #2527 (blocked by #1597, #1600, #1602)
- Blocked builds, join the queue when their blocker closes:
  - #1541 (blocked by #1953, #2122)
  - #1597 (blocked by #1542)
  - #1600 (blocked by #1597)
  - #1602 (blocked by #1600)
- Done for the queue, still open (start no writer):
  - #2122: PR #2140 merged. Keep #2122 open until the flag proof of #1541 is
    recorded.

#### Tier 8 queue: names on vps (score 5)

1. #2746: telemetry docs list #2145 one way

- Live runs, to the live runner:
  - #1358: the body holds the run while `platform-portal` is off. Local
    declares `platform-portal` true on 2026-12-03. Read the body before you
    queue the run.
- Done for the queue, still open (start no writer):
  - #2145: PR #2151 merged. Run item step 7, and check the reloader integration
    case.

#### Tier 9 queue: factory throughput and hygiene (unscored)

1. #2674: cut agent waiting time
2. #2675: navigation friction from the retro
3. #2108: retro fix
4. #2101: retro fix
5. #2102: retro fix
6. #2107: retro fix
7. #2104: retro fix
8. #2106: retro fix
9. #626: record the host-pressure baseline

- Held (start no writer):
  - #1187: the body says the item stays paused until the owner resumes it.
  - #2738: the 2026-12-02 order admits the item only if measured.
  - #2841: the 2026-12-02 order admits the item only if measured.
- Owner items, to the researcher and challenger:
  - #2668: "Remove orchestrate tick and the orchestrator domain; product leads
    drive delivery"
  - #2615
  - #2522
  - #2105
  - #2021
  - #1021
  - #804
  - #994
- Specs and concepts, closed by the lead: #998, #615, #818

#### Tier 10 queue: suborg sandbox, OpenFGA (score 2)

1. #1138: write the OpenFGA ADR

- Live runs, to the live runner:
  - #1143 (blocked by #1142): needs a per-tenant Keycloak, which is not built.
- Blocked builds, join the queue when their blocker closes:
  - #1139 (blocked by #1138)
  - #1140 (blocked by #1139)
  - #1141 (blocked by #1138)
  - #1142 (blocked by #1140, #1141)
- Specs and concepts, closed by the lead: #1130

### Recompute 2026-12-03

#### Graph check

`node skills/bin/harness.mjs plan graph-check --all` ran in audit mode on 2026-12-03 at 20:02Z.

- Critical path: 14 tickets deep, #3178 → #2495 → #1571 → #1554 → #3170 → #3113
  → #2706 → #1636 → #1642 → #1648 → #1651 → #1653 → #1599 → #1603. Proof tail:
  1 link.
- Cycles: none.
- Findings: 289. The kinds are 207 shared-file, 62 cross-product, 9 decision, 8
  owner-action and 3 activation.
- Legacy: 32 open tickets with no shape.

#### Proof-order decisions

Eight items carry an advisor `decision make` comment dated 2026-12-03:
#3123, #3124, #3138, #3139, #3141, #3144, #3145 and #3147.
Each item carries an advisor decision. #1923 also lists each item as a one-way
brief. Treat each item as owner work until the owner answers.
No item of the eight carries a tier label or `paused`.
No item of the eight has a `Refs` line, a sub-issue link or an edge to a tier
ticket.
Each `### Unblocks` section names the work that the decision serves.

- Start no writer for an item of the eight until the item carries a tier label.
- Start no challenger on an item of the eight.
- Apply the new-ticket rule through the graph fix below.
- #3154 is the recorded fix for the inbox noise. Take no action on #3154. #3154
  carries no label.

#### Re-tier proposals for the owner

Only the owner re-tiers.
Change no tier label from the list below.

- #2049 (tier 5): the precheck gap behind #3178 and #3183 blocks tier 1 work.
- #2050 (tier 5): the judge merges a pull request that is behind `main`.
- #2656 (tier 5): a stale harness bundle on kore-agents makes `judge merge`
  refuse approved pull requests.
- #1953 (tier 7): `release-recovery-argocd-refusal` must stay off until #1953
  is resolved.
- #2145 (tier 8): PR #2151 merged, so one check of the reloader integration case
  can close #2145.

#### Owner asks

`harness decision inbox` lists the owner items in #1923. The decision briefs of 2026-12-03 are on kore-agents, in `~/research/plan19-recalc/briefs/`. The owner-facing summary is `owner-decisions.md` in that directory.
On 2026-12-03 the inbox listed these one-way briefs: #3178, #3183, #3202, #3109, #3199, #3169, #3186, #2615, #3123, #3124, #3138, #3139, #3141, #3144, #3145, #3147.
Read the current list with `gh issue view 1923 --json body --jq .body`.
Each of #3123, #3124, #3138, #3139, #3141, #3144, #3145 and #3147 also carries
an advisor decision. "Proof-order decisions" above covers those eight items.
Start no route step for those eight items.

#### Graph fixes for the lead

The recompute changed no issue.

- In this list, "block #a on #b" means: add a blocked-by edge so that #b
  blocks #a.
- Do one fix at a time while you wait for a writer, a judge or a full run.
  Done: each fix below passes its check before the next recompute.
- If a command fails: comment the cause on the ticket. Then take the next fix.
  Done:
  `gh issue view <n> --json comments --jq '.comments[-1].body'` prints the
  comment.
- If a fix needs a choice that this list does not make: run route step 1 for
  the choice. Done: the done check of route step 1 passes.

Owner actions (ADR 0191). Run route step 1 to file the owner's part as a
`shape:decision` brief. Then add a blocked-by edge from each dependent to the
brief.

- File the owner's part of #1500. Dependents: #1506. #2532 covers #1500. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1500:'`
  prints `0`.
- File the owner's part of #1542. Dependents: #1537 and #1597. #2532 covers
  #1542. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1542:'`
  prints `0`.
- File the owner's part of #1544. Dependents: #1545. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1544:'`
  prints `0`.
- File the owner's part of #1565. Dependents: #1568 and #1580. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1565:'`
  prints `0`.
- File the owner's part of #1567. Dependents: #1581. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1567:'`
  prints `0`.
- File the owner's part of #1588. Dependents: #1581 and #1626. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1588:'`
  prints `0`.
- File the owner's part of #1628. Dependents: #1632, #1645 and #1648. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #1628:'`
  prints `0`.
- File the owner's part of #2182. Dependents: #2235. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^owner-action #2182:'`
  prints `0`.

Activations. Block each activation on the live-proof ticket of its flag. When
more than one live-proof ticket fits, run route step 1 to choose the ticket.

- Block #1504 on the live-proof ticket of its flag. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^activation #1504:'`
  prints `0`.
- Block #2217 on the live-proof ticket of its flag. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^activation #2217:'`
  prints `0`.
- Block #2527 on the live-proof ticket of its flag. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^activation #2527:'`
  prints `0`.

Decisions.

- Run route step 1 for #1566, which lacks brief fields. Done:
  `gh issue list --state all --label shape:decision --search '1566 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for #1594, which lacks brief fields. Done:
  `gh issue list --state all --label shape:decision --search '1594 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for #2522, which lacks brief fields. Done:
  `gh issue list --state all --label shape:decision --search '2522 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for #2620, which lacks brief fields. Done:
  `gh issue list --state all --label shape:decision --search '2620 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for #2622, which lacks brief fields. Done:
  `gh issue list --state all --label shape:decision --search '2622 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run item step 7 for #2543 after the work of #2543 merges. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^decision #2543:'`
  prints `0`.
- Run item step 7 for #2544 after the work of #2544 merges. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^decision #2544:'`
  prints `0`.
- Run item step 7 for #2509 after the work of #2509 merges. Done:
  `node skills/bin/harness.mjs plan graph-check --all | grep -c '^decision #2509:'`
  prints `0`.
- Take no action on the finding `decision #1923`, because #1923 is the inbox.
  Done:
  `gh issue view 1923 --json state --jq .state` prints `OPEN`.

Blockers that a body or a comment states. Add each edge with the command in
"When the next item cannot start".

- Block #2499 on #1580. Done:
  `gh api repos/corekraft/kore/issues/2499/dependencies/blocked_by --jq '[.[].number]'`
  lists 1580.
- Block #2499 on #1581. Done:
  `gh api repos/corekraft/kore/issues/2499/dependencies/blocked_by --jq '[.[].number]'`
  lists 1581.
- Block #2067 on #1622. Done:
  `gh api repos/corekraft/kore/issues/2067/dependencies/blocked_by --jq '[.[].number]'`
  lists 1622.

- Block #1152 on #1568. Done:
  `gh api repos/corekraft/kore/issues/1152/dependencies/blocked_by --jq '[.[].number]'`
  lists 1568.
- Block #1153 on #1154. Done:
  `gh api repos/corekraft/kore/issues/1153/dependencies/blocked_by --jq '[.[].number]'`
  lists 1154.
- Block #1153 on #1155. Done:
  `gh api repos/corekraft/kore/issues/1153/dependencies/blocked_by --jq '[.[].number]'`
  lists 1155.
- File a `shape:contract` ticket for the DDL credential path of #2725 and
  #2726. Block #2726 on the contract. Done:
  `gh api repos/corekraft/kore/issues/2726/dependencies/blocked_by --jq '[.[].number]'`
  lists the contract.
- Run route step 1 for decision D2 of #2534. Block #2535 on the brief. Done:
  `gh api repos/corekraft/kore/issues/2535/dependencies/blocked_by --jq '[.[].number]'`
  lists the brief.

Briefs to file.

- Run route step 1 for two open questions in the 2026-12-03 comment on #2719.
  The questions are the flag of `backup-before-migration` and the backup
  identity. Done:
  `gh issue list --state all --label shape:decision --search '2719 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for the three kore-vps proofs of #1404: `in-cluster-ca`,
  `k3s-registry-trust` and `registry-tailnet-forward`. Done:
  `gh issue list --state all --label shape:decision --search '1404 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints the brief.
- Block each live ticket on the #1404 brief when the acceptance criteria of
  the ticket name `kore-vps` for the run. Check these tickets: #1500, #1504,
  #1516, #1534, #1542, #1544, #1545, #1559, #1581, #1603, #1624, #1625, #1648,
  #1998, #2233 and #2536. `<brief>` is the issue number of the #1404 brief.
  Done:
  `gh api repos/corekraft/kore/issues/<brief>/dependencies/blocking --jq '[.[].number]'`
  lists each such ticket.
- Run route step 1 for #1610. The brief chooses the provider of the backup
  bucket. Find each ticket that needs the bought bucket. Add a blocked-by edge
  from that ticket to the brief. Done:
  `gh issue list --state all --label shape:decision --search '1610 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints the brief.

Labels.

- Add `paused` to #3123, #3124, #3138, #3139, #3141, #3144, #3145 and #3147.
  Done: `gh issue list --label paused --label shape:decision --limit 500 --json number`
  lists the eight.
- Comment once on #1923. Name the eight items. Say that the advisor recorded a
  decision on each item, and that #1923 lists each item as a one-way brief. For
  each item, ask the owner to accept or replace the decision. For each item,
  also ask the owner for a tier. Add no blocked-by edge from the `### Unblocks` sections until the
  owner answers.
  Done: `gh issue view 1923 --json comments --jq '.comments[-1].body'` prints
  the comment.
- Remove `ready-for-human` from #1841. The request to merge PR #1965 left
  that label on #1841. Done: `gh issue view 1841 --json labels` shows no `ready-for-human`.
- Queue the #1841 proof with live step 1. Done:
  `gh issue view 1841 --json labels` shows `live-proof`.

Cross-product and shared-file findings.

- Run route step 1 for `cross-product #1586`: a data-protection contract in
  place of the #1657 edge. Done:
  `gh issue list --state all --label shape:decision --search '1586 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for `cross-product #2716`: the edges from #3200 and #3201.
  Done:
  `gh issue list --state all --label shape:decision --search '2716 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- Run route step 1 for `cross-product #3200`: the edge from #2715. Done:
  `gh issue list --state all --label shape:decision --search '3200 in:body created:>=2026-12-03T20:00:00Z' --json number`
  prints a brief.
- #2067 and #1665 share `infra/observability`. Block #2067 on #1665 before
  the writer of #1665 starts. Done:
  `gh api repos/corekraft/kore/issues/2067/dependencies/blocked_by --jq '[.[].number]'`
  lists 1665.
- Before you start a writer on item `<n>`, read the findings that name `<n>`.
  Act on the other cross-product and shared-file findings only at that time.
  Done: each finding for `<n>` has a fix in this list or a brief. Read the
  findings with this command:
  `node skills/bin/harness.mjs plan graph-check --all | grep '#<n>\b'`

No shared-file finding joins two items of the tier 0 to tier 4 queues. The
queues need no fix for shared files.

#### Follow-ups outside this plan

Each follow-up changes a file or a tool outside this plan.

- Make `session spawn` pass `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000` to each
  session that it starts. Remove `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=0`, which
  `tools/harness/src/session/exec.ts` sets for each spawned session.
- `.claude/agents/product-lead.md`, rule 1: allow a lead that works a
  cross-product plan.
- `.claude/agents/product-lead.md`, rule 3: name `session spawn` in place of
  the raw `hc run` example.
- `.claude/agents/product-lead.md`, rule 6: remove the `judge merge` step that
  `judge.md` gives to the judge.
- `.claude/agents/researcher.md`: add a report step, so that `session wait`
  carries the brief number.
- `.claude/agents/writer.md` says effort medium. product-lead rule 3 says
  effort high for a writer.
- The live runner has no agent definition and no recorded start command.
- A spawned writer can inherit `KORE_HARNESS_BUNDLE` from the main checkout.
  The `.claude/hooks` launcher then writes plan files in the main checkout.
- The 2026-12-02 order admits #2738 and #2841 "only if measured". No record
  says what the measure is.

## Steps

### Fresh start

Run this step once, after pull request #3185 merges into `main`. The main
session runs this step, not the lead. Run this step before the action of the
Next line.

1. Run `hc ls --on kore-agents`. Then run `hc get <terminal>` for each terminal.
   A lead has `KORE_ROLE=product-lead`. `plan19-lead` is a lead.
2. Send each lead one message. The message says: write your state file, then
   stop. Then run `hc wait <terminal>` for each lead.
3. When a lead does not stop within its wait, interrupt the lead. If the lead
   still runs, run `hc kill <terminal>`.
4. A lead that you killed after its wait counts as a lead that stopped. For
   each lead that stopped, run `hc kill <terminal>`. Then run
   `hc rm <terminal>`.
5. Find each writer that a stopped lead started. Do this for each stopped
   lead. Find the open pull
   requests with `gh pr list --state open`. Keep each writer that has an open
   pull request. For each other writer, run `hc kill <terminal>`. Then run
   `hc rm <terminal>`.
6. Check the status of `plan19-runner` before you do an action on
   `plan19-runner`. Never kill or remove `plan19-runner` while a live run is in
   progress.
7. Start the lead with the start command in "Who Does What". That command sets
   `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000`. The lead starts from a fresh
   context and reads this plan again.
8. Run `hc get plan19-lead`. Done when: the argv contains
   `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000`, and the turn is 0 or 1.

Next: Run item step 1 for #2543, the first item of the tier 1 queue. Tier 0 has no open issue. Then run item steps 2 to 7 as the queue entry of #2543 says.

### Step 0: Hold and Relabel

- [x] Hold the plan 18 lanes: deliver-2676 finishes its in-flight writer and
      stops (2026-12-01).
- [x] Create `tier:0` to `tier:4` and label 176 open tickets; remove `paused`
      and `horizon:then` from them (2026-12-01).
- [x] Pause every other open ticket except #1923 (2026-12-01).
- [x] Compute the frontier for one agent and move 16 blockers up to their
      dependents' tiers (2026-12-01).
- [x] Apply the adversarial review: roles, skip and route rules, the
      owner-item and live-run mechanics, and the queue fixes (2026-12-01).

### Step 1: Tier 0, Unblock Merging and Record Owner Answers

Not ranked capabilities: work done first, because the merge path carries
every later tier.

- [x] Merge-path blockers: the PR secrets scan reads every branch (#1978); a
      flaky spec budget breaks unrelated PRs (#2896); no safety pattern fits a
      local flag activation (#2929). The judge token cannot merge (#2771): a
      permission only the owner can grant, so it goes the owner-item route.
- [x] Record answers the owner already gave: ADR 0165 (#2595), the Names and
      certificates ADRs (#2633), restorable from freshness and drill (#2611;
      #2610, #1652 and #2220 close as its duplicates), the reserved matcher
      (#2756). The unquoted-tag guardrail (#2913) waits on the owner's
      `guardrail activate` and goes the owner-item route.
- [x] Confirm and close the concepts their specs replaced: #1479, #1480,
      #1484, #1485, #1486.

Tick a box of Step 2 to Step 5 in a recompute pull request. Tick the box when
each ticket on its line is closed or has a recorded live-proof outcome.

### Step 2: Tier 1, Ship an App (score 26)

- [ ] app-flag-state (App flags): #2493 decides where the state lives, then
      #1571, #2495; #1566.
- [ ] app-flag-reading (Golden path): #2494, #1572, #1573.
- [ ] service-delivery-by-digest (App release, Images): #2498, #2618, #2619,
      #2502, #1565, #1567, #1568, #1661, #2724, #2723, #1575 to #1581, #2499,
      #1561, #1588; the shadow migration it needs: #2505, #2506, #1586, #1587.
- [ ] proof-clearance and app-flag-activation (Evidence and activation): #2559,
      #2560, #2022, #2233, #1524, #1530, #1534, #1562, #1489, #1493, #1504,
      #1510, #1989.
- [x] default-host-certificate (Names and certificates): #2553.
- [ ] service-default-hostname (Name serving): #2551, then #2705, #1636.
- [ ] notify-only-alert-path and service-default-alerts (Signals and alerts):
      #2543, #2544, #2737, #2709, #1105.
- [ ] service-secrets and app-repository-plaintext-scan (Secrets): #2879,
      #1599, #1595, #1601, #1527.
- [ ] signed-in-bff-scales (Golden path): #1841.

node-registry-ca-trust, static-frontend-image, kotlin-bff-runtime and
workload-autoscaling also score 26 but are already decided in their domains'
`CAPABILITIES.md` and have no open ticket.

### Step 3: Tier 2, Rebuild the Box (score 8)

- [ ] recovery-objectives (Data protection): the backup source is #2505's
      decision in tier 1, which #2568 follows; then #2534 (closed), #2535,
      #2715, #2716, #2717, #2718, #2719, #2720, #2722, the backup row #1644 to
      #1672 under spec #1610, #1481, and the activation #2536. Owner items
      #2115, #2533 and #2609 are closed.
- [ ] openbao-static-seal (Secrets): #2569, #1603, #2624, #2625, #1594, #1605,
      #2725, #2726.

### Step 4: Tier 3, Names Serve on vps (score 5)

- [ ] Name serving and Names and certificates on vps: #2702 first (it unblocks
      #2703 and #2704), #2714, #1998, #1632, #1634, #1628, #1645, #1648, #1651,
      #1640, #1678, #1622, #1611, #1612, #1623 to #1626, #1653, #1675, #2706 to
      #2708, #2554, #1194, #1195, #2509, #2739 to #2741, #1482, #1483, #2067,
      #1404.
- [ ] The plan 13 gateway flags (ingress-agentgateway,
      gateway-class-change-release, gateway-rollback-order,
      agentgateway-mesh-enrollment) have recorded outcomes. Only the owner
      activates a flag (product-lead rule 7). Run no `harness flag activate`.

### Step 5: Tier 4, Host Maintenance, Suborg Sandbox, Hostname Audit (score 2 to 3)

- [ ] host-maintenance (Host and node): #2532, #2700, #2701, #1500, #1506,
      #1537 to #1539, #1542, #1544, #1545, #1516, #1511.
- [ ] suborg sandbox (Suborgs, Name serving): #2712, #2713, #1673, #1554,
      #1557, #1559, #1582, #1583, #1238, #2944, #1240.
- [ ] hostname-ownership-audit (Name serving): #1642.

## Done When

The plan is done when the four checks pass.

1. For each tier `<k>` from 0 to 10, run `gh issue list --label tier:<k> --state open --limit 500 --json number`. For each printed ticket `<n>`, run `gh api repos/corekraft/kore/issues/<n>/dependencies/blocked_by --jq 'map(select(.state=="open").number)'`. The output names one open dependency. #1923 lists that dependency as a one-way door.
2. Run `gh issue view 1923 --json body --jq .body`. The output lists the set
   of one-way doors from check 1.
3. Run `gh issue list --label live-proof --state open --limit 500 --json number`.
   Each printed item waits on #1404. Each other live run in this plan has a
   recorded outcome.
4. Run `grep '^Next:' infra/plans/19-capability-tiers.md`. The line names one
   action left: the owner re-tiers the `paused` backlog.

These two readings wait for the owner to accept them. "One open dependency" means exactly one. "Lists the set" means exactly that set.

When a check fails, run the items of the queues. Then run a recompute.
