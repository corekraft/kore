---
status: active
summary: The terms the Factory delivery loop uses in its own sense, from the role definition and the launch wrapper to the merge tool, the principles verdict, the idea record and the harness bundle; shared terms link the context map and the root glossary, and the homonyms the map does not list stay open for #2573.
last-verified: 2026-11-30
---

# Factory delivery loop glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the delivery loop terms (idea, safety pattern, two-way door, decision
brief, default on silence, owner inbox), the flag terms (feature flag, environment
flag, harness flag) and _shape_ from the work graph. Outcome, tier, group and
handover are defined in this file in their own sense, and the root glossary's
index links each one here. The harness, guardrail and primary metric are defined
in this file's [Self-improvement](#self-improvement) section, not in the root
glossary, and so is the resume state in its [Work graph](#work-graph) section.
The writer, orchestrator and precheck are defined in this file's
[Agent roles](#agent-roles) section, not in the root glossary.

## Roles and sessions

**Role**:
An agent in the delivery loop's fixed role set, each with a default tier
([The delivery loop's role set](decisions/0117-the-delivery-loop-s-role-set.md#decision)).
Each role's definition is one file in `.claude/agents/`.
_Avoid_: Persona, bot

**Role definition**:
The file in `.claude/agents/` that declares a role's tier and instructions. A
role starts from it as an hc session, and the `factory-roles` flag that once chose
between two copies was retired by #2669
([Factory roles start from their own definitions behind a flag](decisions/0198-factory-roles-start-from-their-own-definitions-behind-a-flag.md)).
_Avoid_: Prompt, config

**Tier**:
The model and effort a role runs at. Its definition declares it, and only an
escalation or a recorded override changes it. A launch's tier has one origin:
the definition, an escalation, or a recorded override.
_Avoid_: Level, size

**Group**:
The label `group=<name>` that `session spawn` sets on a session started as part
of a pair. `session send` reaches a session's parent, its children and its group
siblings, and nothing else.
_Avoid_: Team, channel

**Launch wrapper**:
The wrapper a session starts in. It makes the session's token inside the wrapper,
from the identity store, and then starts the session
([A session's token is made inside its launch wrapper from the identity store](decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md#decision)).
_Avoid_: Launcher, shim

**Terminals port**:
The boundary through which agent sessions reach hc's model of terminals, so
hc's model is reached through one port
([Agent sessions follow hc's model behind a Terminals port](decisions/0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md#decision)).
_Avoid_: Adapter (alone), driver

## Writers and the advisor

**Writer sandbox**:
The OS sandbox a writer session runs under. It confines the session's writes to
its worktree
([Writer panes run under macOS sandbox-exec with a writer token over HTTPS](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision)).
_Avoid_: Container, jail

**Writer token**:
The token a writer session uses over HTTPS, made in its launch wrapper. It is not
the judge's identity, and no other role holds it
([Writer panes run under macOS sandbox-exec with a writer token over HTTPS](decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision);
[Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md#decision)).
_Avoid_: Password, personal access token

**Advisor**:
The read-only role that takes a recommended decision
([Recommended decisions go to an advisor, reserved decisions to the owner](decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
Its decision grants no permission, and the asking session's guards and consent gates
still apply.
_Avoid_: Reviewer, approver

**Reserved decision**:
A decision the advisor does not take. It goes to the owner
([Recommended decisions go to an advisor, reserved decisions to the owner](decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md#decision)).
_Avoid_: Owner decision (alone), escalation

**Tick**:
One run of the orchestrator. It calls no model for a step a rule decides, and it
asks the advisor when no rule picks the next step
([The Orchestrator is a tick with judgment panes](decisions/0121-the-orchestrator-is-a-tick-with-judgment-panes.md#decision);
[The orchestrator asks the advisor when no rule picks the next step](decisions/0186-the-orchestrator-asks-the-advisor-when-no-rule-picks-the-next-step.md#decision)).
_Avoid_: Loop, cron job

**Writer cost**:
The cost of a merged change's writer, read per merged change by the first
launch's tier
([Writer cost is read per merged change by the first launch's tier](decisions/0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md#decision)).
A writer token budget is not decided, so _budget_ has no meaning here yet
(see open questions).
_Avoid_: Spend, budget

## Merging and the precheck

**Principles verdict**:
The verdict of the principles review on one pull request at its exact head. The
merge tool acts on no other verdict
([A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision)).
_Avoid_: Approval, LGTM

**Merge tool**:
The deterministic tool that merges a pull request, through the judge's identity,
only on the principles verdict at its exact head. The judge approves through its
own tool before it merges
([A deterministic merge tool merges on the principles review verdict](decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md#decision);
[The judge approves a pull request through its own tool before it merges](decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md#decision)).
_Avoid_: Auto-merge, bypass

**Developer tooling**:
A path the judge precheck classes as no behaviour change, each named by the ADR
that classes it
([The judge precheck treats developer tooling as no behaviour change](decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md#decision)).
_Avoid_: Infrastructure, harness code

**Added commits**:
The commits a pull request adds to its base. The pull request's secret scan reads
only these
([A pull request's secret scan reads only the commits it adds](decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md#decision)).
_Avoid_: Branch history, diff

## Ideas and outcomes

**Outcome**:
The observed result that closes an idea: an experiment result, a usage result,
or a verification result. A merge is not an outcome. A ranked end-to-end result,
such as shipping an app from push to flag-on, is a cross-domain product, not an
outcome.
_Avoid_: Done, shipped

**Idea record**:
The markdown file in `docs/ideas/` that states an idea and its expected outcome,
mirrored to an issue
([Ideas and outcomes are markdown records mirrored to issues](decisions/0079-idea-and-outcome-records.md#decision)).
_Avoid_: Ticket, task

**Goal check**:
The check that decides an idea's outcome from observed evidence
([Goal check decides an idea's outcome from observed evidence](decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md#decision)).
_Avoid_: Acceptance check, verification

**Retro proposal**:
A proposal a retro writes, which a tool files as an idea
([Retro proposals are filed as ideas by a tool](decisions/0118-retro-proposals-are-filed-as-ideas-by-a-tool.md#decision)).
_Avoid_: Finding, action item

## The harness

**Harness bundle**:
The built package of the harness that skills run. `mise run harness-build` builds
it, and it is never committed
([Harness tools are a TypeScript package bundled for skills](decisions/0082-harness-package-bundled-for-skills.md#decision);
[The harness bundle is a build output, not a committed file](decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md#decision)).
_Avoid_: Committed bundle, dist

**Candidate ruleset**:
The ruleset that audit rules sync into before promotion. Audit mode comes first,
and the main ruleset stays active
([The main ruleset stays active and audit rules sync into a candidate ruleset](decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md#decision)).
_Avoid_: Candidate (alone), staging ruleset

## Code text

**Comment**:
Any text in a code or config file that the language ignores and that a writer
could use to record a justification, including doc comments and lint or type
suppressions. Code carries no comments; the why lives in domain docs and ADRs.
([Code and config carry no comments](../../decisions/0204-code-and-config-carry-no-comments.md#decision))
_Avoid_: Note, annotation, doc comment, suppression

**Directive**:
Ignored text that a tool needs for the file to run at all: a shebang, or a
Dockerfile `# syntax=` line. It is the only ignored text a file may carry, and it
holds no free text.
([Code and config carry no comments](../../decisions/0204-code-and-config-carry-no-comments.md#decision))
_Avoid_: Pragma, comment

## Sessions, reviews and send-backs

**Session result**:
What a finished session leaves its caller: an outcome word, done or blocked, and
a short summary, recorded in its [Report](../../../GLOSSARY.md#agent-roles).
_Avoid_: Finish line, notification, Pane result

**Delivery terminal**:
The plain shell terminal labelled `kore-delivery=1` on a machine that runs the
delivery loop. It runs the tick and is the parent of the sessions the loop
starts; a crash of it ends them, and their worktrees survive. The Mac main
session reaches the one on kore-agents with `hc send kore-agents/<id>`, as
`docs/operations/hc-pin.md` describes.
_Avoid_: Delivery host, loop terminal

**Branch update notice**:
The one follow-up the tick sends a writer session when its PR conflicts with
main or is ready but for being behind: it tells the writer to merge origin/main
and never pushes the branch itself.
_Avoid_: Rebase request, branch update

**Reviewer**:
The role that checks a change against the judgement rules in `AGENTS.md`. A
tool posts its verdict, and the judge reads it.
_Avoid_: Judge, critic

**Researcher**:
The role that investigates a product's decision, tries to make a one-way door
a two-way door, and writes its decision brief.
_Avoid_: Analyst, planner

**Send-back**:
The judge's return of a pull request to its writer, with the reason. The list
of categories a send-back can take lives in code, not here.
_Avoid_: Rejection, bounce

**Send-back category**:
The required reason class on a judge send-back, from a fixed list, set when the
send-back is recorded. A send-back with no category, or one outside the list, is
refused before anything is posted or recorded.
_Avoid_: Reason code, send-back type

**Legacy send-back**:
A judge send-back recorded before 2026-11-16, when the send-back command began
to require a category. The flow report counts it apart as `legacy`, never as
uncategorised or `other`, and leaves it out of the share of `other`; it is not
back-filled.
_Avoid_: Uncategorised send-back (that is one from after the requirement with no category)

**Rework**:
A follow-up sent to a writer session after a judge send-back of the pull request
that writer session started. Any other follow-up is not rework.
Rework is a subset of [Follow-up](../../../GLOSSARY.md#agent-roles).
_Avoid_: Retry, resend

**Review round**:
One pass by the [Judge](../../../GLOSSARY.md#agent-roles) or by a principles review over one head of a pull
request, clean or failed. The judge's pass and the reviewer's pass are separate
rounds by separate roles; a round names neither role's verdict.
_Avoid_: Review cycle, iteration

**Failed review round**:
A review round that found fault: a "Sent back by the judge" comment, or a
principles-review verdict with one or more violations. It differs from **Rework**: a failure the writer fixes without a send is a failed
review round but not rework.
_Avoid_: Rejection, failed review

**Review coverage**:
The share of **Merged changes** with a principles-review verdict for their
head. A verdict on an older head does not count for a later one.
_Avoid_: Review rate, reviewed share

## Autopilot and the digest

**Autopilot**:
The delivery loop running from idea to outcome without a person driving each
step. It applies to how Kore is built, not to what Kore does for its users.
_Avoid_: Auto-merge, CI/CD

**Two-way digest**:
The record of decisions that took their default and changes that merged
without the owner, for the owner to read when they choose. It is not the
advisor's digest.
_Avoid_: Changelog, advisor digest

## Cost and tokens

**Main-session cost**:
The priced model usage of the main session over a window, divided by the merged
changes that merged in that window. It is a window ratio and is never assigned
to a pull request.
_Avoid_: Orchestrator cost, per-PR cost

**Compaction cap**:
The context size, in tokens, past which the main session's history is
compacted.
_Avoid_: Context limit, compaction threshold

**Main-session setup**:
The label a stretch of main-session work gets from recorded facts when the flow
report reads: control (today's main-session model, largest prompt above the
compaction cap), early compaction (the same model, at or under the cap) or Haiku.
With no cap set a stretch with a reading reads "not set", whatever its model. It
is never written or typed.
_Avoid_: Experiment arm, variant

**Weekly token ceiling**:
The limit, in plan-weighted tokens, on one week's token use. The owner sets its
value; it is not read from the plan.
_Avoid_: Token budget, plan limit

**Share of the weekly ceiling**:
A role's plan-weighted tokens in the trailing 7 days as a fraction of the weekly
token ceiling: a rate, read per agent. The flow report labels it "of the weekly
ceiling"; the rows of a level sum, and the sum may pass 100% because agents
overlap in time.
_Avoid_: Plan percentage, usage percentage

**Share of one week's ceiling**:
A merged change's or an idea's total plan-weighted tokens as a fraction of one
week's weekly token ceiling: a size, never a rate, printed with its span. The
flow report labels it "of one week's ceiling" and never puts it in a column with
a **Share of the weekly ceiling**. With no ceiling set it reads "not set", never
zero.
_Avoid_: Plan percentage, usage percentage

**Merged-change cost**:
The all-in dollars of one **Merged change**: its writer's, its reviewer's, and
its share of the judge's and the main session's spend. It is attributed to the
tier of the writer that started the change. The flow report's text prints, for the
merged changes, one summary line in the window (joined count, median and
p90 of all-in dollars and tokens, or "not read" with the joined count below the
minimum, or "insufficient prices" naming the models when one is not in the price table). Per-change rows, and their seconds from first
writer launch to merge, appear only in the JSON form (`costWaiting.mergedChanges.changes`). Each
role's and each idea's figures are session totals and idea spend, not this term.
The headline names no winner.
_Avoid_: Cost per PR, per-PR cost

**Unattributed writer tokens**:
The tokens (and dollars) of writer sessions that no idea's figure holds: a session
whose linked pull request carries no idea (`none`, or none from the poll), or that
has no `pr.linked` event. The flow report's `costWaiting.writing` names them as the
`noIdea` and `noPullRequest` buckets beside the per-idea figures and never adds them
to an idea. Its share, the attributed tokens over all writer tokens in the window, is
a reported reading, not an idea's metric.
_Avoid_: Lost tokens, orphan tokens

**Break-even**:
The **Rework** rounds per **Merged change** at which Haiku's median
**Merged-change cost** reaches Sonnet's. The cost of one round is read from
Haiku's own changes, and a tier with too few merged changes has none.
_Avoid_: Savings point, parity

**Handover**:
A message from a cheap session to the stronger one that passes on a case and
names the reason for it. It is counted as a reading and never enforced.
_Avoid_: Escalation, transfer

## Flow and measurement

**Flow**:
How ideas move through the delivery loop's stages, from idea to outcome,
measured from the ledger as active time, waiting time, toil and event count
per stage.
The flow report maps stage events to stages and names the bottleneck. It can
be limited to a time range and to named ideas, and states which in its scope.
_Avoid_: Pipeline, throughput

**Stage event**:
A timestamped fact about one idea's journey through the delivery loop, such as
a session starting, a terminal going idle, or a pull request merging. It records
that something happened, never what was said or changed.
_Avoid_: Log line, telemetry, trace

**Finish detection**:
The share of a flow report's session results that a finish recorded on the same
terminal noticed within the detection window, a placeholder of 300 seconds. A
result is noticed only when its finish was recorded: for a herdr result, a
`pane.finished` ledger event, recorded when `session wait` saw it; for a
terminal result, when the terminal watch did. A
terminal read or a message to the session records nothing, so it counts as not
noticed. The undetected results split into never noticed (no finish was ever
recorded on the terminal) and late (one was recorded outside the window, or
already used). Lag is how late a finish was recorded, never a merge delay.
Meanings change with the source: a terminal's finish is noticed almost at once,
so the share is read per ledger source and never blended.
_Avoid_: Stop detection, finish rate

**Silent session**:
A session whose last `token.usage` is more than 900 seconds before the flow
report's measuring point, with no report since, and with no background command or
open reserved question on its terminal. The flow report counts silent sessions
beside the recorded stall count, the `pane.stalled` ledger events, which is read per
ledger source: a terminal's stall is a blocked or error event. It is a token-usage reading, not a stalled
terminal.
_Avoid_: Stalled terminal, stall count

**Unmapped event**:
A stage event the flow report cannot place in a stage or attribute to an idea,
such as a label that is not the approval label or a terminal with no role label.
It is counted but left out of every stage.

**Completed idea**:
An idea whose issue has closed, which is its outcome. The flow report names a
bottleneck only once enough ideas have completed.

**Merged change**:
One pull request merged to `main`, the unit a per-merge metric counts. It
measures delivering a change, never an idea reaching its outcome.
_Avoid_: Shipped, delivered idea

**Bottleneck**:
The stage of the delivery loop with the largest share of waiting time, waiting
on a person included, and so the one that limits how fast ideas reach
outcomes.
_Avoid_: Slow step

**Toil**:
Time a person or an agent spends not advancing work: waiting, starting up,
stopping, retrying.
_Avoid_: Overhead, idle time

**Window effort**:
The one effort, part of a Tier, at which both arms of the writer-tier window
launch. The owner sets it when opening the window.

**Randomized launch**:
A writer launch that the window's draw assigned to an arm: the drawn Sonnet or
the control Haiku. A writer launch chosen by hand is not randomized.

**Arm**:
One of the groups of writers a window compares, defined by the Tier of each
writer's first launch.

**Guard metric**:
A flow-report metric several ideas move, which each of them must not worsen
and none of them claims.
_Avoid_: Guardrail (a rule that blocks), shared metric, counter-metric

**Group run**:
One run of the whole suite on the newest commit of `main`. It covers each
merge since the group run before it.
_Avoid_: Batch, merge train

**Attached result**:
The record of the tests that an agent ran before its push, for one exact
commit. The command that runs the tests writes it, and the agent types none of
it.
_Avoid_: Self-report, pasted output

**Fixed merge check**:
The code that decides if a pull request merges, from its checks, its proof, its
review and the state of `main`. It asks no model.
_Avoid_: AI judge, merge bot

**Sensitive change**:
A change of security, secrets, access rights, guards or workflows. Its tests
always run on GitHub, and its limit to merge is 10 minutes.
_Avoid_: Risky change

**Live change**:
A change that reaches the users of production when it merges.
_Avoid_: Dangerous change

## Proposals

**Proposal**:
A retro finding in a fixed form that a tool files as an idea. It is not an idea
until filed.
_Avoid_: Suggestion, recommendation

## Delivery loop

- [Idea](../context-map.md#delivery-loop): shared (context map)

**Safe delivery**:
A change that can land on trunk without exposing users to unproven behaviour.
_Avoid_: Safe to deploy

- [Safety pattern](../context-map.md#delivery-loop): shared (context map)

- [Two-way door](../context-map.md#delivery-loop): shared (context map)

- [One-way door](../context-map.md#delivery-loop): shared (context map)

- [Decision brief](../context-map.md#delivery-loop): shared (context map)

- [Default on silence](../context-map.md#delivery-loop): shared (context map)

- [Owner inbox](../context-map.md#delivery-loop): shared (context map)

**Friction**:
Anything that makes Kore fail to just work for its user; treated as a breaking
point.
_Avoid_: Papercut, nice-to-have

## Agent roles

**Orchestrator**:
The role that drives an approved idea to an outcome, filled by a tool rather
than an agent.
_Avoid_: Planner, manager, lead

**Challenger**:
The role that tests a decision brief on a different model from its
researcher, judges whether it is a two-way door, and adds its strongest
counter-argument. One from outside the product also tests every brief that
reaches the owner.
_Avoid_: Reviewer, critic

**Main session**:
The session the owner attends, which starts role sessions and talks to them. It
has no agent definition, holds the owner's token and is never spawned.
_Avoid_: Orchestrator session, orchestrating session, driver

**Terminal**:
A process run by hc: it has a parent, labels and a live or finished state, and
is addressed as `t7` or `kore-agents/t7`. A session is one terminal. The harness
reads a terminal's status from hc, never from its screen.
_Avoid_: Process, shell

**Report**:
A session's result as a file, `.kore/report/<session>.json`, written with the
next `seq` before a one-line notice names the file to its parent. Only a report
makes a session done; a terminal that stopped with no report is blocked.
_Avoid_: Result line, result scrape

**Reader**:
An agent that only reads and summarizes for another agent.
_Avoid_: Explorer, researcher

**Writer**:
An agent that changes files for one piece of work.
_Avoid_: Implementer, coder

**Follow-up**:
A message sent to a writer session after its brief, by the main session or a
tool. hc's tag names its sender, so the message carries its provenance without a
typed line. A GitHub comment a tool writes keeps its sender line.
_Avoid_: Nudge, ping

**Judge**:
An agent that decides whether a change is a safe delivery under its declared
safety pattern, merges it through the merge tool, and, when it is not, sends it
back to its writer through the orchestrator with the reason.
_Avoid_: Approver, Reviewer (a separate role)

**Precheck**:
The deterministic evidence a change is checked against before any judgement. A
failing precheck sends the change back by itself.
_Avoid_: Lint, gate

**Tool**:
A deterministic script that does a step in place of an agent, and may launch
agents.
_Avoid_: Helper, utility

## Harness commands

**Help guide**:
The `--help` output of the `harness` command, in three layers: the root guide
(`harness --help`), a domain guide (`harness <domain> --help`) and a command
guide (`harness <domain> <command> --help`). The root and domain guides are
declared in the help domain. Each command guide and its flags come from the
command's help record, kept beside the command, so a flag cannot drift from its
description.
_Avoid_: Usage text, man page

## Self-improvement

**Harness**:
The agents, skills, tools, hooks and rules that run the delivery loop, as
opposed to Kore itself.
_Avoid_: Tooling, scaffolding

**Guardrail**:
A harness rule that blocks or gates an unsafe action. Changing one may be
automatic, but turning a changed one on needs a person's approval. The
guardrail inventory (`.claude/guardrails.yaml`) lists each guard rule with its
kind, mode (`audit` warns and records a ledger event; `enforce` blocks) and
owner. A deny rule is a guardrail too: its permission patterns are generated
into the settings deny list when it enforces, and the guard warns on a match
when it audits, since a settings deny cannot warn. The `main` ruleset is a
guardrail too, one inventory entry per rule (`main-ruleset-<rule>`): `main`
stays active, an audit rule syncs into the `main-candidate` ruleset in GitHub's
`evaluate` enforcement, and promoting it moves it into `main`
(`harness ruleset sync`, [The main ruleset stays active and audit rules sync into a candidate ruleset](decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md)). `harness ruleset insights` summarizes what
the candidate would have blocked.
_Avoid_: Check, policy

**Primary metric**:
The one flow-report metric a harness idea claims to move, which no other idea
open in the same window claims, read from events the changed code does not
write.
_Avoid_: Hypothesis metric (the frontmatter field that holds it), KPI

**Ledger**:
The append-only record of every stage event, shared by all work in progress on
a machine. It is written only through its tool and never edited by hand.
_Avoid_: Log, journal, history

## Progress and evidence

**Capability ladder**:
The five rungs a capability climbs on its way to users: decided, contract
merged, built behind a flag, proven on kore-vps, live. A rung is read from what
has happened to the capability's items, never kept by hand. Progress is the
rungs climbed per week, while no capability is live yet.
_Avoid_: Status, maturity level

**Live (capability)**:
A capability whose flag is activated on kore-vps. Activation in local counts
for no rung above built.
_Avoid_: Done, shipped, enabled

**Fall**:
A rung a capability loses after climbing it, such as a reverted contract or a
flag turned back off. Reported beside the climbs, never subtracted from them.
_Avoid_: Regression, rollback

**Flow baseline**:
The waits, work in progress and shares measured over the 14 days to
2026-11-28, frozen in the [Product Lanes Plan](../../../infra/plans/18-product-lanes.md), against which each later step's effect is an
outcome.
_Avoid_: Benchmark, before-state

**Change evidence**:
What a pull request shows of itself: the change run with its real output, a
diagram of what changed, and the proofs of its guarantee, made by a tool for
its head commit. A part is present or skipped by a stated reason, never
silently absent.
_Avoid_: Evidence set (an app flag's activation signals), PR description, proof

**Stale change evidence**:
Change evidence made for a commit that is no longer the pull request's head.
It counts as missing.
_Avoid_: Outdated, old evidence

## Work graph

**Resume state**:
The written note a parked piece of work keeps on its issue: what was done,
what comes next and the main commit it was checked against, so a returning
agent neither repeats nor contradicts it.
_Avoid_: Handoff, checkpoint

## Terms with two meanings

These words mean something else elsewhere. The context map's
[Terms with two meanings](../terms-with-two-meanings.md) lists each
pair, and each domain keeps its own sense.

- **Contract** (shape): the render-only step of a capability's chain, under
  [Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md).
  Database change uses it for a contract migration.
- **Outcome**: the observed result that closes an idea, as above. Evidence and
  activation uses it for one activation window's verdict on an app flag.
- **Tier**: the model and effort a role runs at. Data services uses it for a
  tenancy level.
- **Candidate**: the candidate ruleset, as above. Images and App release uses
  it for its candidate, an image digest, as the context map's list of terms with
  two meanings gives it.

## Open questions

These four words also have homonyms the map does not list, so their other senses
are not defined here. They stay open for [#2573](https://github.com/corekraft/kore/issues/2573)
(the charter's open question 5):

- **Judge**: this file defines the Judge role under [Agent roles](#agent-roles).
  The homonym question is only about other domains' senses: an identity
  (`kore-judge`), an app ([Writer panes act as the owner and the judge is an App](decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)), and the precheck's package.
- **Guard**: a hook that enforces an AGENTS.md rule. The read-only role guard
  (role-read-only) was removed by [Read-only roles are bounded by their role definitions, not the role-read-only guard](decisions/0202-read-only-roles-are-bounded-by-their-role-definitions-not-the-role-read-only-guard.md),
  and the writer's guard-file refusal went with it (#2770 (e)). Read-only roles
  are bounded by their definitions' `disallowedTools` (#2763 (b), #2847 (R0)).
  The role rules still in `.claude/guardrails.yaml` are role-worktree and
  role-no-merge (enforce) and role-hc-raw (audit only). The unquoted heredoc
  tag refusal is its own enforced row, unquoted-heredoc-tag (idea 0106), and
  the role-read-only row is gone (#2916).
  `checkProtected` in `guard-role-protected.ts` refuses host secrets for every
  role, and gated harness commands and workflow dispatch for the writer. The
  decision-page role is in the audit set (`AUDIT_ROLES` in `guard-roles.ts`):
  its bound blocks, secret reads, merges, pushes to main, flag activations and
  outside writes, warn and the call runs, unless a common enforced rule blocks
  it. [Containment comes from identities and a sandbox, not role guards](decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) does not count a role guard as containment.
- **Session**: an hc session and `session spawn`.
- **Ledger**: the stage ledger here, and the rollout schema ledger in Platform
  releases.

**Lane** is not listed here: [Lanes are products built from capabilities](../../decisions/0190-lanes-are-products-built-from-capabilities.md)'s product lane is one of the context map's
[shared terms](../context-map.md#shared-terms), so it is linked there.
