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

## Cost

**Handover**:
A message from a cheap session to the stronger one that passes on a case and
names the reason for it. It is counted as a reading and never enforced.
_Avoid_: Escalation, transfer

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

**Tier**:
The model and effort a role runs at. Its definition declares it, and only an
escalation or a recorded override changes it. A launch's tier has one origin:
the definition, an escalation, or a recorded override.
_Avoid_: Level, size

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

**Retirement**:
Deleting a feature flag, its off path and their tests once it has soaked.
_Avoid_: Cleanup, removal

## Backup and recovery

**Protection class**:
How a thing on the box comes back after the box is lost: rebuilt from git, rebuilt from elsewhere, regenerated, or backed up. Each thing on the box has exactly one.
_Avoid_: Backup tier, recovery tier

**Recovery kit**:
The keys and credentials the owner holds off the box and off the controller so that every backup stays readable and the box can be rebuilt. The repository lists where each is held, never a value.
_Avoid_: Key backup, escrow

**Recovery hold**:
The state of a rebuilt environment in which no application is synced until its databases are restored. It is lifted by the restore, never by the application.
_Avoid_: Maintenance mode, freeze

## Ingress

**Internal zone**:
The name an organization owns under the internal domain, beside its public zone: `<organizationId>.<internal domain>`, so suborg `api` owns `api.internal.example.com` on a platform with an external Gateway. On a one-domain platform the internal zone is the public zone. A suborg states its internal zone in its record, as it states its zone; the two never coincide where the domains differ.
_Avoid_: Private zone, tailnet zone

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
An image digest that release automation built and signed but that is not yet
deployed. Images produces it ([images glossary](docs/domains/images/GLOSSARY.md))
and the App release pipeline turns it into a **Bump**. A newer candidate
supersedes a queued one. Candidate also names the Factory delivery loop's
ruleset that audit rules sync into before promotion (ADR 0090); the two senses
are listed under the context map's
[terms with two meanings](docs/domains/context-map.md#terms-with-two-meanings).
_Avoid_: Release candidate, build, artifact, release (alone)

**Bump**:
The platform's change to an application record in git that points it at a
**Candidate**'s digest. It is a pull request the judge verifies and merges, and
it touches nothing but the digest and its attestation references.
_Avoid_: Deploy, promotion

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

**Resume state**:
The written note a parked piece of work keeps on its issue: what was done,
what comes next and the main commit it was checked against, so a returning
agent neither repeats nor contradicts it.
_Avoid_: Handoff, checkpoint
