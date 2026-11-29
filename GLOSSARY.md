# Kore

Kore is a platform repository and the agent-driven delivery loop that builds
it. This glossary names the concepts both share.

## Delivery loop

**ADR**:
An architecture decision record in `docs/decisions`: one numbered Markdown file
holding a decision, the context behind it and its consequences, listed in
`docs/index.md`.
_Avoid_: Design doc, decision log

**Idea**:
A proposed change, stated with the outcome it is expected to produce. The
start of the delivery loop.
_Avoid_: Feature request, task

**Outcome**:
The observed result that closes an idea: an experiment result, a usage result,
or a verification result. A merge is not an outcome. A ranked end-to-end result,
such as shipping an app from push to flag-on, is a cross-domain product, not an
outcome.
_Avoid_: Done, shipped

**Autopilot**:
The delivery loop running from idea to outcome without a person driving each
step. It applies to how Kore is built, not to what Kore does for its users.
_Avoid_: Auto-merge, CI/CD

**Safe delivery**:
A change that can land on trunk without exposing users to unproven behaviour.
_Avoid_: Safe to deploy

**Safety pattern**:
The declared reason a change is safe to land on trunk: no behaviour change,
feature flagged, dark launched, branch by abstraction, or expand and contract.
_Avoid_: Merge strategy

**Two-way door**:
A change or decision that is behind an off flag or changes no behaviour, is
undone completely by a revert, has no external effect and destroys or
supersedes nothing. Something other than its author judges it so.
_Avoid_: Low-risk, safe decision

**One-way door**:
A change or decision that fails any part of the two-way-door test. It never
takes a default and waits for the owner.
_Avoid_: Risky change

**Decision brief**:
The one-page form in which a decision reaches the owner: question, options,
evidence, recommendation, reversibility and what was tried to make it
reversible, what it unblocks, and its default if it is a two-way door.
_Avoid_: Proposal, RFC

**Default on silence**:
A two-way-door decision taking its recommended option when the owner has not
answered by its stated date.
_Avoid_: Auto-approval, lazy consensus

**Owner inbox**:
The one place the owner reads decisions waiting for them, sorted by how many
items each unblocks.
_Avoid_: Owner queue, needs-the-owner list

**Two-way digest**:
The record of decisions that took their default and changes that merged
without the owner, for the owner to read when they choose. It is not the
advisor's digest.
_Avoid_: Changelog, advisor digest

**Friction**:
Anything that makes Kore fail to just work for its user; treated as a breaking
point.
_Avoid_: Papercut, nice-to-have

## Product lanes

**Capability**:
One thing the platform offers, said in user terms, such as "an operator
restores a database into a scratch copy". It climbs from decided to contract,
built behind a flag, proven and live.
_Avoid_: Feature, story

**Domain**:
A set of capabilities that share vocabulary, invariants and data, and change
together. It is found by grouping capabilities, never by folder, and it owns
the code it declares.
_Avoid_: Code domain, area, topic lane

**Dormant domain**:
A domain with no open work. It has a charter, capabilities, a glossary and
ADRs, but no lane until work arrives.
_Avoid_: Inactive domain, legacy area

**Domain product**:
The lane that builds one domain. It is the domain, with its own backlog,
researcher, challenger, judge and workers.
_Avoid_: Topic lane, team

**Cross-domain product**:
A lane that owns a result needing several domains. It owns only the
integration: the end-to-end contract, the glue, the end-to-end live proof and
the activation. It asks domains for capabilities and never changes their code.
_Avoid_: Epic, integration team

**Charter**:
A domain's statement of what it offers and refuses, its invariants and the
code it owns.
_Avoid_: Mission, README

**Context map**:
The list of domains and cross-domain products, how they depend on each other,
the terms they share and the terms that mean different things in different
domains.
_Avoid_: Domain map, architecture diagram

**Platform-wide ADR**:
An ADR that sets a rule for how the whole repository or factory works, or binds
many domains. It stays at the root; every other ADR lives with its domain.
_Avoid_: Global ADR, shared ADR

## Agent roles

**Orchestrator**:
The role that drives an approved idea to an outcome, filled by a tool rather
than an agent.
_Avoid_: Planner, manager, lead

**Researcher**:
The role that investigates a product's decision, tries to make a one-way door
a two-way door, and writes its decision brief.
_Avoid_: Analyst, planner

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

**Session result**:
What a finished session leaves its caller: an outcome word, done or blocked, and
a short summary, recorded in its **Report**.
_Avoid_: Finish line, notification, Pane result

**Report**:
A session's result as a file, `.kore/report/<session>.json`, written with the
next `seq` before a one-line notice names the file to its parent. Only a report
makes a session done; a terminal that stopped with no report is blocked.
_Avoid_: Result line, result scrape

**Delivery terminal**:
The plain shell terminal labelled `kore-delivery=1` on a machine that runs the
delivery loop. It runs the tick and is the parent of the sessions the loop
starts; a crash of it ends them, and their worktrees survive. The Mac main
session reaches the one on kore-agents with `hc send kore-agents/<id>`, as
`docs/operations/hc-pin.md` describes.
_Avoid_: Delivery host, loop terminal

**Group**:
The label `group=<name>` that `session spawn` sets on a session started as part
of a pair. `session send` reaches a session's parent, its children and its group
siblings, and nothing else.
_Avoid_: Team, channel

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

**Branch update notice**:
The one follow-up the tick sends a writer session when its PR conflicts with
main or is ready but for being behind: it tells the writer to merge origin/main
and never pushes the branch itself.
_Avoid_: Rebase request, branch update

**Judge**:
An agent that decides whether a change is a safe delivery under its declared
safety pattern, merges it through the merge tool, and, when it is not, sends it
back to its writer through the orchestrator with the reason.
_Avoid_: Approver, Reviewer (a separate role)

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

**Reviewer**:
The role that checks a change against the judgement rules in `AGENTS.md`. A
tool posts its verdict, and the judge reads it.
_Avoid_: Judge, critic

**Precheck**:
The deterministic evidence a change is checked against before any judgement. A
failing precheck sends the change back by itself.
_Avoid_: Lint, gate

**Tool**:
A deterministic script that does a step in place of an agent, and may launch
agents.
_Avoid_: Helper, utility

## Change safety

**Capacity budget**:
What one cluster may commit to apps: what the node can allocate, less what the
platform's own pods request. The suborg quotas together may use only a fixed
share of it, so a rollout has headroom. An app that does not fit is refused
before it is delivered.
_Avoid_: Quota (a quota enforces one suborg's share of the budget, it is not the
budget), limit

**Maintenance window**:
The announced time in which the one outage a host needs, a kernel reboot, is
allowed to happen. Everything else about maintenance leaves apps up.
_Avoid_: Downtime, outage window

**Soak**:
The time a release stays active under watch, with no revert and no failed
health, before a contract step may follow it. Each rollout sets its own.
_Avoid_: Bake time, burn-in

## Cost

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

**Handover**:
A message from a cheap session to the stronger one that passes on a case and
names the reason for it. It is counted as a reading and never enforced.
_Avoid_: Escalation, transfer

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

**Rework**:
A follow-up sent to a writer session after a judge send-back of the pull request
that writer session started. Any other follow-up is not rework.
Rework is a subset of **Follow-up**.
_Avoid_: Retry, resend

**Review round**:
One pass by the **Judge** or by a principles review over one head of a pull
request, clean or failed. The judge's pass and the reviewer's pass are separate
rounds by separate roles; a round names neither role's verdict.
_Avoid_: Review cycle, iteration

**Failed review round**:
A review round that found fault: a "Sent back by the judge" comment, or a
principles-review verdict with one or more violations. It differs from
**Rework**: a failure the writer fixes without a send is a failed review round
but not rework.
_Avoid_: Rejection, failed review

**Review coverage**:
The share of **Merged changes** with a principles-review verdict for their
head. A verdict on an older head does not count for a later one.
_Avoid_: Review rate, reviewed share

**Break-even**:
The **Rework** rounds per **Merged change** at which Haiku's median
**Merged-change cost** reaches Sonnet's. The cost of one round is read from
Haiku's own changes, and a tier with too few merged changes has none.
_Avoid_: Savings point, parity

**Send-back**:
The judge's return of a pull request to its writer, with the reason. The list
of categories a send-back can take lives in code, not here.
_Avoid_: Rejection, bounce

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
(`harness ruleset sync`, ADR 0090). `harness ruleset insights` summarizes what
the candidate would have blocked.
_Avoid_: Check, policy

**Proposal**:
A retro finding in a fixed form that a tool files as an idea. It is not an idea
until filed.
_Avoid_: Suggestion, recommendation

**Tier**:
The model and effort a role runs at. Its definition declares it, and only an
escalation or a recorded override changes it. A launch's tier has one origin:
the definition, an escalation, or a recorded override.
_Avoid_: Level, size

**Window effort**:
The one effort, part of a Tier, at which both arms of the writer-tier window
launch. The owner sets it when opening the window.

**Randomized launch**:
A writer launch that the window's draw assigned to an arm: the drawn Sonnet or
the control Haiku. A writer launch chosen by hand is not randomized.

**Arm**:
One of the groups of writers a window compares, defined by the Tier of each
writer's first launch.

**Primary metric**:
The one flow-report metric a harness idea claims to move, which no other idea
open in the same window claims, read from events the changed code does not
write.
_Avoid_: Hypothesis metric (the frontmatter field that holds it), KPI

**Guard metric**:
A flow-report metric several ideas move, which each of them must not worsen
and none of them claims.
_Avoid_: Guardrail (a rule that blocks), shared metric, counter-metric

**Toil**:
Time a person or an agent spends not advancing work: waiting, starting up,
stopping, retrying.
_Avoid_: Overhead, idle time

**Bottleneck**:
The stage of the delivery loop with the largest share of waiting time, waiting
on a person included, and so the one that limits how fast ideas reach
outcomes.
_Avoid_: Slow step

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

**Stage event**:
A timestamped fact about one idea's journey through the delivery loop, such as
a session starting, a terminal going idle, or a pull request merging. It records
that something happened, never what was said or changed.
_Avoid_: Log line, telemetry, trace

**Ledger**:
The append-only record of every stage event, shared by all work in progress on
a machine. It is written only through its tool and never edited by hand.
_Avoid_: Log, journal, history

**Flow**:
How ideas move through the delivery loop's stages, from idea to outcome,
measured from the ledger as active time, waiting time, toil and event count
per stage.
The flow report maps stage events to stages and names the bottleneck. It can
be limited to a time range and to named ideas, and states which in its scope.
_Avoid_: Pipeline, throughput

**Unmapped event**:
A stage event the flow report cannot place in a stage or attribute to an idea,
such as a label that is not the approval label or a terminal with no role label.
It is counted but left out of every stage.

**Merged change**:
One pull request merged to `main`, the unit a per-merge metric counts. It
measures delivering a change, never an idea reaching its outcome.
_Avoid_: Shipped, delivered idea

**Completed idea**:
An idea whose issue has closed, which is its outcome. The flow report names a
bottleneck only once enough ideas have completed.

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
2026-11-28, frozen in plan 18, against which each later step's effect is an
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

## Harness commands

**Help guide**:
The `--help` output of the `harness` command, in three layers: the root guide
(`harness --help`), a domain guide (`harness <domain> --help`) and a command
guide (`harness <domain> <command> --help`). The root and domain guides are
declared in the help domain. Each command guide and its flags come from the
command's help record, kept beside the command, so a flag cannot drift from its
description.
_Avoid_: Usage text, man page

## Testing

**Unit**:
One class, or one function treated as a class with a single method. It is the
thing a unit test exercises.
_Avoid_: Module, component

**Unit test**:
A test of one unit alone. Everything the unit depends on that has behaviour is
replaced with a mock, including pure helpers and other units in its own
domain. Only types, error classes and constants are real. Unit tests gate
every commit.
_Avoid_: Fast test, spec

**Integration test**:
A test that real units from built domains work together. It may run local
processes and use files, but never a cluster or the network. It may replace a
domain's own cluster-facing modules with scripted replies. Integration tests
never gate a commit. They gate a merge only for a change to the commit
hooks, and a failing one stops a release.
_Avoid_: Script test, wiring test, bundle test

**Live test**:
A test that creates, changes or destroys a cluster. It runs only when asked.
_Avoid_: Integration test, live spec, e2e test

**Code domain**:
A group of units with one area of responsibility inside one tool. Units in
other code domains reach it only through its public surface. It sits inside
one domain's owned code. Older ADRs and plans call it a domain.
_Avoid_: Domain (that is the capability grouping), package, layer

**Distroless runtime image**:
The image an application runs in, holding no shell and no package manager. Images may be built in any stage, but only a distroless one runs.
_Avoid_: Slim image, minimal image

## Chart locks

**Main chart lock**:
A chart lock that may feed a local proof but never counts for flag activation.
_Avoid_: Dev lock, snapshot lock

**Release chart lock**:
The chart lock that counts for flag activation.
_Avoid_: Tag lock, final lock

## Flags and production

**Feature flag**:
A flag that holds back a platform capability until it is proven live. It is
retired once it is on in every environment it applies to.
_Avoid_: Toggle, switch

**Environment flag**:
A flag that selects how one kind of environment is built, not a capability. It
stays a flag and is never retired.
_Avoid_: Feature flag, environment variable

**Harness flag**:
A flag for the delivery loop's own tooling. It is read where the loop runs, not
in the cluster.
_Avoid_: Platform flag

**Flag manifest**:
The one file that declares each flag's kind, the environments it applies to and
the flags it requires.
_Avoid_: Flag registry, flag list

**Proof run**:
A live run that turns one new flag on in an environment from the pull request
that carries it, using only release chart and image locks, to produce that
flag's outcome.
_Avoid_: Test run, canary

**Rollout run**:
A run that brings an environment to a release, from the release tag and its
locks, and is recorded when it finishes.
_Avoid_: Deploy, sync

**Flag soak**:
The time a flag stays on in every environment it applies to, with no revert,
before it may be retired. Not the **Soak** of a release.
_Avoid_: Burn-in, soak

**Retirement**:
Deleting a feature flag, its off path and their tests once it has soaked.
_Avoid_: Cleanup, removal

## Backup and recovery

**Protection class**:
How a thing on the box comes back after the box is lost: rebuilt from git, rebuilt from elsewhere, regenerated, or backed up. Each thing on the box has exactly one.
_Avoid_: Backup tier, recovery tier

**Backup target**:
The S3-compatible store that backups are written to, declared once for an environment with a kind, interim or off-host.
_Avoid_: Backup bucket, backup destination

**Interim target**:
A backup target that does not survive the loss of the box. Backups written to it prove the mechanics, not the protection, and every report names it as such.
_Avoid_: Local target, test target

**Off-host target**:
A backup target that survives the loss of the box. A service with data does not go public until the environment has one.
_Avoid_: Remote target, cloud target

**Restorable backup**:
The newest backup of a database when its manifest matches the object in the target, it is under 24 hours old, and a restore drill of the mechanism has passed recently. Only a restorable backup satisfies a contract release or a destroy.
_Avoid_: Fresh backup, valid backup

**Recovery kit**:
The keys and credentials the owner holds off the box and off the controller so that every backup stays readable and the box can be rebuilt. The repository lists where each is held, never a value.
_Avoid_: Key backup, escrow

**Canary database**:
A platform-owned synthetic database with fixed rows, backed up like any other, whose restore is verified weekly without a person. It holds no real data.
_Avoid_: Test database, drill database

**Recovery hold**:
The state of a rebuilt environment in which no application is synced until its databases are restored. It is lifted by the restore, never by the application.
_Avoid_: Maintenance mode, freeze

## Ingress

**Internal Gateway**:
The Gateway that answers only on the tailnet. Every service is reachable through it by default, and every platform name lives behind it.
_Avoid_: Private gateway, tailnet gateway

**External Gateway**:
The Gateway that answers on the public internet. A service reaches it only when its spec says so, and only for the hostnames it claims.
_Avoid_: Public gateway, edge gateway

**Hostname claim**:
A hostname a service lists in its spec so the platform serves it. The first claim merged wins and holds the name exclusively until the record or its suborg is removed.
_Avoid_: Hostname request, domain registration

**Reserved name**:
A label no service may claim and no suborg may take, kept in one file the owner reviews.
_Avoid_: Blocked name, protected name

**Foreign name**:
A claimed hostname under a domain the platform does not own. It is served only on the External Gateway, and only after a certificate authority has proved that its public DNS points at the platform.
_Avoid_: External domain, custom domain

**Internal name**:
The name every service has under the internal zone of its suborg. It never reaches public DNS.
_Avoid_: Private name, tailnet name

**Internal zone**:
The name an organization owns under the internal domain, beside its public zone: `<organizationId>.<internal domain>`, so suborg `api` owns `api.internal.example.com` on a platform with an external Gateway. On a one-domain platform the internal zone is the public zone. A suborg states its internal zone in its record, as it states its zone; the two never coincide where the domains differ.
_Avoid_: Private zone, tailnet zone

## DNS and the domain

**Platform domain**:
The one bought domain the platform serves apps under, held as a single zone at
the DNS provider. Every suborg's default names derive from it. Its real value is
a run-time value; the repository holds only the placeholder domain.
_Avoid_: Root domain, base domain

**Placeholder domain**:
The non-resolving domain a managed environment's overlay declares in place of
the platform domain, so validation and every test run without a real name.
_Avoid_: Fake domain, dummy domain

**Run-time value**:
A setting supplied by the environment of the machine that runs Kore and never
committed, for a fact that is public but kept out of the repository, such as
the platform domain or the host's public address. It is not a secret, so it is
not encrypted.
_Avoid_: Local config, env override

**Fixed record**:
A DNS record the infrastructure code owns, such as the apex, the certificate
authority restriction or the mail records. The route controller never edits it.
_Avoid_: Static record, manual record

**Route record**:
A DNS record the route controller creates from a route's hostname and
withdraws only by its own ownership record.
_Avoid_: App record, dynamic record

**Ownership record**:
The TXT record that marks a route record as the route controller's. A record
without one is never edited by it.
_Avoid_: Registry record, marker record

**Foreign domain**:
Any domain other than the platform domain, including one the owner owns. The
platform serves a name under it once a certificate challenge proves its DNS
points here, and never writes its DNS or holds a credential for it.
_Avoid_: Custom domain, external domain

## App model

**Service**:
The deployed unit of an application: one name, one suborg, one set of components, one app record. A repository may hold several.
_Avoid_: App (informal only), microservice, workload

**App repository**:
The repository an application's source lives in, outside the Kore repository. It holds source, a build file and the application's declarations, never manifests.
_Avoid_: App repo mirror, source mirror

**App record**:
The pair of files in the Kore repository that describe one service: the spec file, which people review, and the release file, which only the platform writes.
_Avoid_: Registration, service manifest

**Spec file**:
The half of an app record that says what a service is and may do: its suborg, repository, components, resources, grants, hostnames and gateway.
_Avoid_: Service definition

**Release file**:
The half of an app record that says what runs: the signed digest of each component and the on or off state of each flag. Only the platform writes it.
_Avoid_: Lock, deploy file

**Suborg**:
An organization one level below the tenant root. It is the namespace, quota and trust boundary of its services, the second label of their hostnames, and may be a short-lived sandbox that is torn down whole.
_Avoid_: Team, project, tenant

**Suborg namespace**:
The one namespace a suborg's services share, named exactly like the suborg and owned by the platform, never by Argo CD or a service.
_Avoid_: App namespace, service namespace

**Grant**:
An entry in a service's spec that lets another named service in another suborg reach it. Without one, traffic between suborgs is denied.
_Avoid_: Allow rule, exception

## App delivery

**Platform workflow**:
The reusable workflow the platform owns, which every application repository
calls pinned by commit SHA. It builds the image, runs the deterministic evals
and signs the **Attestations**; its identity is the only signer admission
trusts, so an application can call the evals but cannot fake their result.
_Avoid_: Pipeline, CI template

**Attestation**:
A signed statement about one image digest made by the **Platform workflow**: the
eval result, the declared flags, or the classified migrations. Admission requires
the image signature and every attestation before a pod runs.
_Avoid_: Provenance, report

**Candidate**:
An image digest the **Platform workflow** built, evaluated and signed from an
application's main branch, not yet deployed anywhere. A newer candidate
supersedes a queued one.
_Avoid_: Release candidate, build

**Bump**:
The platform's change to an application record in git that points it at a
**Candidate**'s digest. It is a pull request the judge verifies and merges, and
it touches nothing but the digest and its attestation references.
_Avoid_: Deploy, promotion

**App flag**:
A flag an application declares in its own repository (name, default off, owner,
safety pattern) and reads at run time. The platform alone holds its on/off state
and alone turns it on, from live evidence and a recorded outcome. A flag in an
environment overlay is a platform flag, not an app flag.
_Avoid_: Feature toggle, runtime flag

**Rollout**:
How an **App flag** is exposed in a controlled way: a kind (flag, canary or dark
launch), the criteria that must hold and a **Soak window**, all declared by the
app. The platform turns the flag on only when a rollout's criteria hold.
_Avoid_: Release, launch

**Soak window**:
The time a rollout must hold its criteria before the platform acts on it, set
per rollout and as short as hours. It is also the time a release named as
last-used must have run before a **Contract release** may follow. There is no
fixed minimum.
_Avoid_: Bake time, cooldown

**Dark deploy**:
Rolling a **Candidate** out with every flag it introduces off, so the new code
runs and the new behaviour does not.
_Avoid_: Silent deploy

**Expand migration**:
A schema change that the previous release still runs correctly against. A
normal release carries only these.
_Avoid_: Additive migration

**Contract migration**:
A schema change that removes what an earlier release stopped using. It ships
alone, in a later release, after the soak.
_Avoid_: Cleanup migration, destructive migration

**Contract release**:
A release that carries only a contract step and names the earlier release in
which the thing was last used: a data contract (contract migrations only) or a
code contract (a flag and its off path deleted, no migration). It states its
**Soak window**.
_Avoid_: Cleanup release

**Shadow migration**:
A run of a release's migrations, schema or data, against a copy of the database
restored from a backup, before the real migration runs. The real migration runs
only when the shadow run passed.
_Avoid_: Dry run, rehearsal

**Break-glass**:
The emergency primitive that lets a release skip the **Shadow migration**. Every
use is recorded and shown to the owner, and it bypasses nothing else.
_Avoid_: Override, force

## App flag activation

**Activation window**:
The period over which the platform reads an app flag's evidence set before it turns the flag on. A window ends `confirmed`, `refuted` or `inconclusive`; missing evidence is never `confirmed`.
_Avoid_: Soak, canary

**Evidence set**:
The fixed signals the platform produces and reads in an activation window, the same for every app. Series an app pushes about itself are not part of it.
_Avoid_: Health check, metrics

**App flag outcome**:
The platform-written, append-only record of one activation window's verdict and evidence for an app's flag. It is not an Outcome, which closes an idea.
_Avoid_: Flag proof, verdict

## Work graph

**Shape**:
The one kind of step a ticket is in a capability's chain: decision, contract,
implementation, live proof or activation, or developer tooling outside any
chain.
_Avoid_: Ticket type, category

**Needed-to-build edge**:
A blocked-by link without which the blocked ticket cannot be written. Any edge
into a ticket that is not a live proof or an activation.
_Avoid_: Hard dependency

**Needed-to-prove edge**:
A blocked-by link that only a proof needs: an edge into a live-proof or
activation ticket. The build it belongs to proceeds against a stub.
_Avoid_: Soft dependency

**Hot-file edge**:
A blocked-by link that exists only because two tickets change the same file,
so they never run at once.
_Avoid_: Merge conflict, lock

**Contract test**:
A test of the boundary between two products, written and owned by the
product that asks for a capability and passed by the product that provides
it before the request closes.
_Avoid_: Integration test, acceptance test

**Merge queue**:
The single ordered line in which approved pull requests land, one at a time,
each brought up to date with main and re-proven before it merges.
_Avoid_: Auto-merge, merge train

**Proof rehearsal**:
The local run of a flag's tests and renders at the head commit that must pass
before the flag takes a live-proof slot. It never runs anything live.
_Avoid_: Dry run, shadow migration

**Resume state**:
The written note a parked piece of work keeps on its issue: what was done,
what comes next and the main commit it was checked against, so a returning
agent neither repeats nor contradicts it.
_Avoid_: Handoff, checkpoint
