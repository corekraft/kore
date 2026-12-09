---
status: active
summary: Accepted 2026-12-01. Work the open backlog in tiers ranked from docs/domains/ranking.yaml (value times two when urgent), labelled tier:0 to tier:4 on GitHub, then the backlog tiers tier:5 to tier:10 added 2026-12-02; every other open ticket is paused, and plan 18's lanes are on hold until the tiers clear.
last-verified: 2026-12-04
---

# Capability Tiers Plan

## Purpose

On 2026-12-01 the backlog held 320 open issues across 16 domains, five dormant
domains and the factory. A pause or a `horizon:then` hold kept about 120 of them
waiting. The lanes of the [Product Lanes Plan](18-product-lanes.md) worked whatever their product's queue offered. So the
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
- The Mac main session is the only one that runs a live proof, one at a time,
  and it runs it only against kore-vps. No live run runs on kore-agents, as the
  2026-12-08 refinement of [Live proofs run on kore-vps, top cross-domain products first](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md) orders.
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
- This plan overrides the open pull request cap of product-lead rule 2. The
  lead has no cap on open pull requests; "How to Run One Item" limits
  concurrency by host load and the file rule. The load rule of product-lead
  rule 2 still applies.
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
- On 2026-12-03 the owner closed the [No Code Comments Plan](20-no-code-comments.md). The open tickets [No code comments: pinned ast-grep check, one strip, and an identity check](https://github.com/corekraft/kore/issues/2947) and
  #3076 are not plan 19 work unless the owner gives them a tier.
- A tier ticket is a ticket with a label from `tier:0` to `tier:10`. Each tier
  ticket carries exactly one such label.
- Each other open ticket carries `paused`. The exception is #1923, the owner's
  decision inbox.
- A tier ticket carries neither `paused` nor `horizon:then`.
- The owner unpaused the `horizon:then` tickets on 2026-12-05. The next
  recompute gives each of them a tier from its computed priority, and removes
  its `horizon:then` label. That first tier is the owner's re-tier.
- The lead may start a griller (`session spawn --role griller`) on the host for
  an unfiled follow-up or a parent that has no tickets yet. The griller is
  read-only, so the lead files the tickets that its report lists, with the
  tier of their parent.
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
  `routed to owner items (Capability Tiers Plan)` on the item.
- Send each item that needs a live run to the Mac main session, which runs it
  on kore-vps. Comment `routed to the Mac main session (Capability Tiers Plan)`
  on the item.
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

The queue counts an item as done when one of these is true:

- The pull request merged into main.
- The judge approved the pull request and handed it to `harness queue merge`.
- A recorded decision exists.
- The lead parks the item, with the reason in a comment.

An issue counts as done when `gh issue view <n> --json state --jq .state` prints
`CLOSED`.

Park a pull request that needs a live run before merge. Add the `live-proof`
label to the item, as in live step 1. Put a comment on the pull request that
names the item. Run item step 6
after the Mac main session records the outcome. A cluster-facing
`no-behaviour-change` pull request needs a live run before merge.

### New tickets and specs

- Give a tier label to each new ticket that is a split, a follow-up or a
  blocker of a tier ticket. Use the highest tier of the tier tickets that the
  new ticket relates to. A relation is `Refs #n`, a sub-issue link or a
  blocked-by edge.
- Add `paused` to each other new ticket. Add a comment on #1923 that names the
  ticket. Never edit the body of #1923.
- A child of a spec or concept is a GitHub sub-issue of that spec or concept.
- Close a spec or concept when the last sub-issue closes and each live-proof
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

Run many items at once (owner, 2026-12-05: the target is as many merged pull
requests each hour as the host carries). After item step 4 starts a writer, go
back to item step 1 for the next free item. Do not wait for one writer before
you start the next. Return to item steps 5 to 7 for an item when its writer
reports. Only the host load in item step 2 and the file rule below limit how
many writers run.

- An item with a running writer is not free, even before its writer opens a
  pull request. Check `hc ls` for a terminal named `issue-<n>-*` before you
  start one.
- File rule: start no writer for an item that touches a file a running writer or
  your open pull request also changes. When you cannot tell from the issue,
  start it. The later writer resolves a conflict by rebasing on `main`.
- When a ticket is too big for one Haiku writer (about 100K of session size),
  split it into vertical slices first. "New tickets and specs" tells how. A
  split gets the tier of its ticket. Each slice is one writer and one pull
  request.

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

- Start when: the item step **Check the item** has finished.
- Do: run these three commands in this order.

  ```sh
  git pull --ff-only
  mise run harness-build
  cat /proc/loadavg
  ```

- Done when: `git pull --ff-only` exits `0`. `mise run harness-build` exits
  `0`. The first number that `cat /proc/loadavg` prints is 8 or less.
- If not: start no writer. When a writer that you started is running, run
  `hc wait <terminal>` on the oldest one. The wait has no fixed duration. Then
  run item step 2 again.

**Item step 3: Comment, when the queue entry gives a comment.**

- Start when: the item step **Check the host** has finished.
- Do: post the comment. Put your sender line first in the comment.

  ```sh
  gh issue comment <n> --body 'sender: product-lead <session> (gh issue comment)

  <comment>'
  ```

- Done when: `gh issue view <n> --json comments --jq '.comments[-1].body'`
  prints your comment.
- If not: run the command once more. On a second failure, take the next item.

**Item step 4: Start the writer.**

- Start when: the item steps **Check the item** to **Comment, when the queue entry gives a comment** have finished.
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
  `session send`. When the writer terminal closes, start a new writer.

**Item step 6: Get the judge.**

- Start when: the item step **Get the review and the full run** has finished.
- Do: start a judge. Read the report of each terminal that you started. Then
  close each terminal whose report you read.

  ```sh
  node skills/bin/harness.mjs session spawn --role judge --name pr<pr>-judge --pr <pr> --idea <n> --brief 'Judge pull request #<pr>.'
  ```

- Done when: `gh pr view <pr> --json state --jq .state` prints `MERGED`.
- If not: for a send-back, apply "Send-backs". When `queue merge` updated the
  branch from `main`, the approval is no longer valid. In that case, run item
  step **Get the review and the full run** again. After that step, start a new judge. For a pull request that the judge approved on its current
  head and stays open, run `queue merge` again.

**Item step 7: Close the issue.**

- Start when: the item step **Get the judge** has finished.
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
  brief. `<new>` is the issue number of the new brief. The step also ends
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

- If not: when `decision make` refuses because the owner reserves the category, go to
  route step 5.

**Route step 5: List a one-way door for the owner.**

- Start when: the brief stays a one-way door, or the owner reserves the category.
- Do: run `node skills/bin/harness.mjs decision inbox`. After the owner
  replies, run `node skills/bin/harness.mjs decision answer`.
- Done when: `gh issue view 1923 --json body --jq .body` lists the brief. After
  the reply, `gh issue view <brief> --json state --jq .state` prints `CLOSED`.
- If not: read the error of the command. Comment the cause on the brief.

## Live Runs

The lead starts no live run and does no live run (the product-lead rule [Built, proven, live.](../../.claude/agents/product-lead.md)). The
owner closed this plan's live runner on 2026-12-08. The Mac main session is the
only one that runs a live proof, and it runs each live run against kore-vps, one
at a time. No live run runs on kore-agents. Until kore-vps accepts deploys
([Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404)),
a run that needs kore-vps waits, and the Mac main session skips it.

**Live step 1: Queue a run.**

- Start when: a flag or pull request needs a live run.
- Do: for a flag, run `node skills/bin/harness.mjs proof rehearse <flag> --test '<test>'`
  at the head commit. `<test>` is the flag test that the acceptance criteria
  name. When the acceptance criteria name no test, queue nothing. Comment the
  gap on the item.
  For a pull request with no flag, run no rehearsal. Post the comment below on
  the item, and add the `live-proof` label to it.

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

- `<environment>` is `vps`. A live run runs only against kore-vps.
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
- Do: leave the run to the Mac main session. It runs against kore-vps, one at a
  time, once [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404)
  lets kore-vps accept deploys. The main session takes the oldest `live-proof`
  item of the highest tier. It records the outcome with
  `harness outcome record` and removes the label.
- Done when:
  `gh issue view <n> --json labels,comments --jq '{labels:[.labels[].name],last:.comments[-1].body}'`
  shows no `live-proof`, and the last comment names the outcome.
- If not: when the Mac main session cannot take the queued items, post one
  comment on [Lane run: owner items](https://github.com/corekraft/kore/issues/1923).
  The comment names each queued item. Post no second comment for the same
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

- Start when: the recompute step **Collect the facts** has finished.
- Do: start one writer on branch `plan19-recompute-<date>` as in item step 4.
  `<date>` is the date in UTC, in the form YYYY-MM-DD.
  Put the new lists in the brief.
  Tell the writer to run `plan tick` and `plan next` with `--plan 19`.
  Tell the writer to pass `--run 'git diff --stat origin/main...HEAD'` and to run no local kb-check.
  Then run item steps 5 and 6.
- Done when: `gh pr view <pr> --json state --jq .state` prints `MERGED`.
- If not: apply "Send-backs". Between recomputes, work from this file and `gh`,
  never from memory.

## Frontier for One Agent

Computed on 2026-12-01 from each ticket's open native blockers and the
blockers its body names. Three Haiku readers read them, and an adversarial review checked them. A wave is a dependency level: every item in wave n has its
blockers in earlier waves or earlier tiers. A blocker in a lower tier moves
up to its dependent's tier. So no tier waits on a later one. These blockers move up: ["Deliver services from the per-environment records into their suborg namespaces"](https://github.com/corekraft/kore/issues/1554),
#1557, #1583, #1594, #1634, #1673, #2706, #2712, #2713 and #2714 to tier 1;
#1500, #1506, #1537, #1538 and #1542 to tier 2; #1642 to tier 3.

The lists below were re-derived from GitHub on 2026-12-04.
A `(wave n)` tag records the 2026-12-01 level of an item.
A queue keeps the earlier order of each item that stays.
A queue lists each added item last, in issue number order.

This plan does not follow one edge. Run route step 1 for that edge.

- ["Remove the per-service Gateway path, the foreign-host fallback and the old gateway field"](https://github.com/corekraft/kore/issues/1653) natively blocks the ticket below.
  ["Give each service its secrets: names in the spec, a path per service, a guard rule and rotation"](https://github.com/corekraft/kore/issues/1599) is in service secrets, tier 1.
- ["Remove the per-service Gateway path, the foreign-host fallback and the old gateway field"](https://github.com/corekraft/kore/issues/1653) waits on the external-path proof.
  That proof is ["Add the dispatched public-probe job and write the live proof for the external path"](https://github.com/corekraft/kore/issues/1651). It also waits on the owner's domain buy.
- While the edge stays, ["Give each service its secrets: names in the spec, a path per service, a guard rule and rotation"](https://github.com/corekraft/kore/issues/1599) waits.
  The wait is the owner's domain buy.

### Tier 0 queue

On 2026-12-04, one open issue carries `tier:0`: #3269. Its build merged in PR #3301. Its live proof is not queued, because its acceptance criteria name no flag test and no live run command (comment of 2026-12-04 on #3269). Tier 0 has no queue and no build work.
Check with `gh issue list --label tier:0 --state open --json number --jq '.[].number'`.
An item other than #3269 in the output means: take that item first.

### Tier 1 queue

1. #3232: Signer guard: refuse an on: value the workflow-permissions guard cannot read whole
2. #3257: Signals and alerts: a notify-only rule reads a verdict ConfigMap's age, behind a new flag (for #1530)
3. #3259: Signals and alerts: the one shared push target and its event-age rule, behind a new flag (ADR 0214)
4. #3295: Capability request (Telemetry): stop loading the collector health alerts in Prometheus once their Grafana rules are on (for #3236)
5. #3315: Tests leave temp folders and processes behind until /tmp runs out of inodes
6. #3317: The judge's hostname claim check runs whatever kore build is on disk, however old
7. [`Proof rehearsal: pass the platform lock files to the offline render, so a local flag can be rehearsed`](https://github.com/corekraft/kore/issues/3318)

- Owner items or not agent work:
  - #1504 (blocked by #3283, #3291)
  - #1565 [unblocked, not buildable]
  - #1566 (blocked by #3231)
  - #1588 [unblocked, not buildable]
  - #1594 (blocked by #1595, #3234)
  - #1841 [unblocked, not buildable]
  - #3227
  - #3231
  - #3234
  - #3237
  - #3238
  - #3287
  - #3289
  - #3291
- Live runs, to the Mac main session:
  - #1534 (blocked by #1524, #1562, #3283)
  - #1567 (blocked by #1565, #3238)
  - #1580 (blocked by #1524, #1565, #1568, #1571, #1572, #1578, #1586, #1587, #3237, #3318)
  - #1581 (blocked by #1567, #1573, #1579, #1580, #1588, #3227, #3238, #3283)
  - #2233 (blocked by #3283)
- Blocked builds, join the queue when their blocker closes:
  - #1524 (blocked by #1571)
  - #1530 (blocked by #1524, #3257, #3258)
  - #1554 (blocked by #1571)
  - #1557 (blocked by #1554)
  - #1562 (blocked by #1571, #3167)
  - #1568 (blocked by #1565, #3237)
  - #1571 (blocked by #3183)
  - #1572 (blocked by #1571)
  - #1573 (blocked by #1572)
  - #1575 (blocked by #1568)
  - #1576 (blocked by #1575)
  - #1577 (blocked by #1576)
  - #1578 (blocked by #1571, #1577)
  - #1579 (blocked by #1577, #1586)
  - #1583 (blocked by #1554)
  - #1586 (blocked by #1571, #1657, #2506, #3287)
  - #1587 (blocked by #1586)
  - #1595 (blocked by #1557)
  - #1599 (blocked by #1583, #1595, #1653)
  - #1601 (blocked by #1595)
  - #1636 (blocked by #1554, #1586, #2705, #2706, #3170)
  - #2499 (blocked by #1580, #1581; the body also names an `app-delivery` soak)
  - #2506 (blocked by #3183)
  - #2705 (blocked by #3109)
  - #2706 (blocked by #3113)
  - #2737 (blocked by #3169)
  - #2879 (blocked by #3186)
  - #3113 (blocked by #3170)
  - #3158 (blocked by #3183)
  - #3167 (blocked by #3289)
  - #3170 (blocked by #1554)
  - #3258 (blocked by #3257)
  - #3260 (blocked by #3259)
- Done for the queue, still open (start no writer):
  - #2494: PR #3085 merged. #1580 records the owed proof.
  - #2502: PR #3106 merged. #1580 records the owed proof.
  - #3270: PR #3300 merged.
  - #3271: PR #3294 merged.
- Specs and concepts still open: #1489, #1510, #1527, #1561

### Tier 2 queue

1. #2725 (wave 0): Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag (for #1605)
2. #3201 (added 2026-12-03): Data protection: hand the backup job's inputs to platform-config
3. #2535: Implement the restorable rule and the append-only drill evidence record
4. #3220: Host and node: set the vps maintenance window to every Sunday 03:00 UTC, confirmed
5. #3222: Contract (Secrets): how a migration asks OpenBao for a short-lived DDL credential (for #2725 and #2726)

- Owner items or not agent work:
  - #2536 (blocked by #1671, #1672, #3283)
  - #3190 [unblocked, not buildable]
  - #3256
  - #3263
  - #3280
  - #3281
  - #3282
  - #3284
  - #3285
  - #3286
- Live runs, to the Mac main session:
  - #1500 (blocked by #1537)
  - #1542 (blocked by #3283)
  - #1603 (blocked by #1594, #1595, #1599, #1601, #3283)
  - #1671 (blocked by #1644, #1647, #1649, #1668, #2535)
  - #1672 (blocked by #1506, #1659, #1660, #1662, #1668, #1671)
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
  - #1655 (blocked by #3195)
  - #1657 (blocked by #3192)
  - #1658 (blocked by #2719, #2720)
  - #1659 (blocked by #2569)
  - #1660 (blocked by #3192)
  - #1662 (blocked by #3194)
  - #1663 (blocked by #3263, #3281)
  - #1665 (blocked by #3206)
  - #1668 (blocked by #1506)
  - #1670 (blocked by #1546)
  - #2569 (blocked by #1595)
  - #2715 (blocked by #3202)
  - #2716 (blocked by #2715, #3200, #3201, #3285)
  - #2719 (blocked by #3256)
  - #2720 (blocked by #1649)
  - #2726 (blocked by #3222; the body names the Secrets ADR the DDL credential item writes)
  - #3192 (blocked by #3183)
  - #3194 (blocked by #3199)
  - #3195 (blocked by #3199)
  - #3200 (blocked by #2715, #3286). Before you start its writer, read the comment of 2026-12-03 on #3200.
  - #3206 (blocked by #1644)
  - #3274 (blocked by #3270)
- Done for the queue, still open (start no writer):
  - #2719: PR #3204 merged. #3256 blocks it. The comment of 2026-12-03 holds #2719 open until a live proof.
  - #3276: PR #3306 merged.
- Open PR of another session, start no writer. These tickets follow [The delivery loop improves itself inside an owner charter](../../docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md):
  - Ticket ["Loop charter: narrow the reserved matcher to the hard limits of the charter ADR, behind a flag"](https://github.com/corekraft/kore/issues/3272).
  - PR ["feat(decision): match only charter hard limits behind decision-charter-matcher"](https://github.com/corekraft/kore/pull/3303).
  - Ticket ["Merge: land a judged PR with a green full run without the owner, except a change to a charter file"](https://github.com/corekraft/kore/issues/3275).
  - PR ["feat(harness): hold a charter file change for the owner behind loop-merge-charter-guard"](https://github.com/corekraft/kore/pull/3304).
- Also start no writer for ["Decision pipeline: refuse a duplicate brief, close the superseded one, and cap challenger rounds at two"](https://github.com/corekraft/kore/issues/3273).
- Also start no writer for ["Decision pipeline: route a brief by the latest challenger verdict across its supersession chain"](https://github.com/corekraft/kore/issues/3302). It follows the first ticket.
- PR ["feat(decision): route a superseding brief by the latest verdict across its chain"](https://github.com/corekraft/kore/pull/3309) merged when checked on 2026-12-04.
- Specs and concepts still open: #1610

### Tier 3 queue

1. #1623 (wave 0): Refine ADR 0042 and ADR 0142 for the run-time domain, one zone and ACME
2. ["Name serving: vps Gateway node ports match the port table, and external-gateway refuses without host addresses"](https://github.com/corekraft/kore/issues/2703) (wave 0).
   It is for ["Refuse a vps overlay whose node ports or host addresses disagree with the port table"](https://github.com/corekraft/kore/issues/1632).
3. #2704 (wave 0): Names and certificates: platform-dns on vps refuses before any change without host addresses (for #1632)

- Owner items or not agent work:
  - #1404 [unblocked, not buildable]: assigned to the owner.
  - #1622 [unblocked, not buildable]
  - #1628 [unblocked, not buildable]
  - #1998
  - #2554
  - #3212
  - #3283
- Live runs, to the Mac main session:
  - #1624 (blocked by #3283)
  - #1625 (blocked by #1624, #3283)
  - #1648 (blocked by #1628, #1632, #1636, #1642, #1645, #3283)
  - #1651 (blocked by #1640, #1646, #1648)
- Blocked builds, join the queue when their blocker closes:
  - #1626 (blocked by #1546, #1588, #3227)
  - #1632 (blocked by #1628, #2702, #2703, #2704)
  - #1640 (blocked by #1636)
  - #1642 (blocked by #1636)
  - #1645 (blocked by #1628, #1632)
  - #1646 (blocked by #1636, #1647, #2707)
  - #1653 (blocked by #1651, #1658)
  - #1675 (blocked by #1651)
  - #1678 (blocked by #1624)
  - #2067 (blocked by #1622, #1665)
  - #2702 (blocked by #3212)
  - #2707 (blocked by #1647)
  - #3278 (blocked by #3270, #3271)
- Done for the queue, still open (start no writer):
  - ["Live proofs: a scheduled run proves waiting local flags, records outcomes and activates them in local"](https://github.com/corekraft/kore/issues/3277).
    PR ["feat(harness): prove waiting local flags on a schedule behind loop-live-proofs"](https://github.com/corekraft/kore/pull/3310) merged.
    The ticket names no flag test or command.
- Open PR of another session, start no writer: #3307 (PR #3313), #3312 (PR #3314), #3212 (PR #3213)
- Specs and concepts still open: #1611, #1612

### Tier 4 queue

1. #3217: Host and node: record ADRs 0151 and 0152 as accepted with the weekly Sunday 03:00 UTC reboot window
2. #3223: Host and node: install kore-agent-panes where the kernel reboot playbook calls it
3. [`Factory: record how to restart an ordinary agent pane, whose brief is passed inline`](https://github.com/corekraft/kore/issues/3224)

- Owner items or not agent work:
  - #1516 (blocked by #3283)
  - #2947 [unblocked, not buildable]: assigned to the owner.
  - #3225 (blocked by #3293)
  - #3293
- Live runs, to the Mac main session:
  - #1238
  - #1544 (blocked by #3283)
  - #1545 (blocked by #1539, #1544, #3283)
  - #1559 (blocked by #1554, #1557, #1582, #3283)
- Blocked builds, join the queue when their blocker closes:
  - #1240 (blocked by #1233)
  - #1539 (blocked by #1538, #2700)
  - #1582 (blocked by #1554, #1557, #1595)
  - #2944 (blocked by #1238, #1559)
- Done for the queue, still open (start no writer):
  - #2700: PR #3218 merged.
- Specs and concepts still open: #1511

### Backlog Tiers 5 to 10

Added 2026-12-02 on the owner's instruction, from a triage of the 141 open
tickets that had no tier. Re-derived from GitHub on 2026-12-04: each numbered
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

- Owner items or not agent work:
  - #1988: carries `needs-info`.
  - #2182
  - #2217 (blocked by #2215): the owner approved on 2026-11-30. The approval
    takes effect when #2215 has its result.
  - #2274 (blocked by #2273): the owner approved on 2026-11-30. Local already
    declares `decision-two-way-check` true.
- The lead runs no activation and starts no brief for one (product-lead rule
  7).
- Live runs, to the Mac main session:
  - #2037 (blocked by #3318)
  - #2273
  - #2275

#### Tier 6 queue: ship-an-app extensions (score 26)

1. #2004: PodDisruptionBudget and replica audit
2. #1158: SLO rules ADR (ADR 0177 decides where the rules live)
3. #1159: promtool-test the existing service alert rules
4. #1237: add the service-probes chart
5. #2621: static frontend outside the cluster
6. #2023: goal check records an outcome
7. #3248: Golden path: file the built BFF sign-in as a proposed ADR

- Owner items or not agent work:
  - #2620 (blocked by #3240)
  - #2622 (blocked by #3243): BFF sign-in ADR.
  - #3240
  - #3243
- Live runs, to the Mac main session:
  - #1157 (blocked by #1156)
  - #1162 (blocked by #1161)
  - #1244 (blocked by #1243)
- Blocked builds, join the queue when their blocker closes:
  - #1152 (blocked by #1568)
  - #1154 (blocked by #1152)
  - #1155 (blocked by #1152)
  - #1153 (blocked by #1152, #1154, #1155)
  - #1156 (blocked by #1153, #1155)
  - #1160 (blocked by #1158)
  - #1161 (blocked by #1158, #1159, #1160)
  - #1243 (blocked by #1237)
  - #1245 (blocked by #1243)
- Specs and concepts still open: #1149, #1150, #1230

#### Tier 7 queue: rebuild the box (score 8)

1. #1953: refuse a Helm rollback of an app release that Argo CD owns

- Owner items or not agent work:
  - #2527 (blocked by #1597, #1600, #1602)
- Blocked builds, join the queue when their blocker closes:
  - #1541 (blocked by #1953, #2122)
  - #1597 (blocked by #1542)
  - #1600 (blocked by #1597)
  - #1602 (blocked by #1600)
- Done for the queue, still open (start no writer):
  - [`Refuse the Argo CD rollback only once kore-config-delivery is installed`](https://github.com/corekraft/kore/issues/2122).
    PR [`feat(platform): refuse an Argo CD rollback only once kore-config-delivery is installed`](https://github.com/corekraft/kore/pull/2140) merged.
    Keep that issue open until the flag proof of ["Refuse a Helm rollback of a release Argo CD owns"](https://github.com/corekraft/kore/issues/1541) has a record.

#### Tier 8 queue: names on vps (score 5)

1. #2746: telemetry docs list #2145 one way

- Live runs, to the Mac main session:
  - #1358: the body holds the run while `platform-portal` is off. Local
    declares `platform-portal` true on 2026-12-03. Read the body before you
    queue the run.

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
- Owner items or not agent work:
  - #804 [unblocked, not buildable]
  - #1187 [unblocked, not buildable]
  - #2021 [unblocked, not buildable]
  - #2105 [unblocked, not buildable]
  - #2522
  - #2615
  - #2668 [unblocked, not buildable]: "Remove orchestrate tick and the orchestrator domain; product leads drive delivery"
  - #2738 [unblocked, not buildable]
  - #2841 [unblocked, not buildable]
  - #994
  - #1021
- Specs and concepts still open: #615

#### Tier 10 queue: suborg sandbox, OpenFGA (score 2)

1. #1138: write the OpenFGA ADR

- Live runs, to the Mac main session:
  - #1143 (blocked by #1142): needs a per-tenant Keycloak, which is not built.
- Blocked builds, join the queue when their blocker closes:
  - #1139 (blocked by #1138)
  - #1140 (blocked by #1139)
  - #1141 (blocked by #1138)
  - #1142 (blocked by #1140, #1141)
- Specs and concepts still open: #1130

### Recompute 2026-12-04

#### Graph check

`node skills/bin/harness.mjs plan graph-check --all` ran in audit mode on 2026-12-04.

- Critical path: 13 tickets deep, #3183 → #1571 → #1554 → #3170 → #3113 → #2706
  → #1636 → #1642 → #1648 → #1651 → #1653 → #1599 → #1603. Proof tail: 1 link.
- Cycles: none.
- Findings: 262. The kinds are 179 shared-file, 71 cross-product, 9 decision, 3
  activation and 0 owner-action.
- Legacy: 31 open tickets with no shape.
- The activation findings are #1504, #2217 and #2527.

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
  resolves.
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

Cross-product and shared-file findings.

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
- A spawned writer can inherit `KORE_HARNESS_BUNDLE` from the main checkout.
  The `.claude/hooks` launcher then writes plan files in the main checkout.
- The 2026-12-02 order admits #2738 and #2841 "only if measured". No record
  says what the measure is.
- `harness proof rehearse` passes no platform lock files, so no local flag rehearsal can run.
  Ticket [`Proof rehearsal: pass the platform lock files to the offline render, so a local flag can be rehearsed`](https://github.com/corekraft/kore/issues/3318) must land first.

## Steps

Next: Run item step 1 for #3232, the first tier 1 queue item.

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
6. Check whether a live run is in progress before you act on its terminal.
   Never kill or remove a terminal while a live run is in progress.
7. Start the lead with the start command in "Who Does What". That command sets
   `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000`. The lead starts from a fresh
   context and reads this plan again.
8. Run `hc get plan19-lead`. Done when: the argv contains
   `CLAUDE_CODE_AUTO_COMPACT_WINDOW=150000`, and the turn is 0 or 1.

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

- [x] Merge-path blockers: the PR secrets scan reads every branch. One is ["The PR secrets scan reads every branch on origin, so one stale branch fails every PR"](https://github.com/corekraft/kore/issues/1978). A
      flaky spec budget breaks unrelated PRs: ["flag-retire-command.spec.ts runs over its 2000 ms spec-file budget in CI, failing unrelated PRs"](https://github.com/corekraft/kore/issues/2896). No safety pattern fits a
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
each ticket on its line closes or has a recorded live-proof outcome.

### Step 2: Tier 1, Ship an App (score 26)

- [ ] app-flag-state (App flags): #2493 decides where the state lives, then
      #1571; #1566.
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
      #2737, #2709, #1105.
- [ ] service-secrets and app-repository-plaintext-scan (Secrets): #2879,
      #1599, #1595, #1601, #1527.
- [ ] signed-in-bff-scales (Golden path): #1841.

node-registry-ca-trust, static-frontend-image, kotlin-bff-runtime and
workload-autoscaling also score 26 but are already decided in their domains'
`CAPABILITIES.md` and have no open ticket.

### Step 3: Tier 2, Rebuild the Box (score 8)

- [ ] recovery-objectives (Data protection): the backup source is #2505's
      decision in tier 1, which #2568 follows; then #2534 (closed), #2535,
      #2715, #2716, #2717, #2719, #2720, #2722, the backup row #1644 to
      #1672 under spec #1610, and the activation #2536. Owner items
      #2115, #2533 and #2609 are closed.
- [ ] openbao-static-seal (Secrets): #2569, #1603, #2624, #2625, #1594, #1605,
      #2725, #2726.

### Step 4: Tier 3, Names Serve on vps (score 5)

- [ ] Name serving and Names and certificates on vps: #2702 first (it unblocks
      #2703 and #2704), #2714, #1998, #1632, #1634, #1628, #1645, #1648, #1651,
      #1640, #1678, #1622, #1611, #1612, #1623 to #1626, #1653, #1675, #2706 to
      #2707, #2554, #1194, #1195, #2509, #2067, #1404.
- [ ] The plan 13 gateway flags (ingress-agentgateway,
      gateway-class-change-release, gateway-rollback-order,
      agentgateway-mesh-enrollment) have recorded outcomes. Only the owner
      activates a flag (product-lead rule 7). Run no `harness flag activate`.

### Step 5: Tier 4, Host Maintenance, Suborg Sandbox, Hostname Audit (score 2 to 3)

- [ ] host-maintenance (Host and node): #2700, #1500, #1506,
      #1537 to #1539, #1542, #1544, #1545, #1516, #1511.
- [ ] suborg sandbox (Suborgs, Name serving): #2712, #2713, #1673, #1554,
      #1557, #1559, #1582, #1583, #1238, #2944, #1240.
- [ ] hostname-ownership-audit (Name serving): #1642.

## Done When

The plan counts as done when the four checks pass.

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
