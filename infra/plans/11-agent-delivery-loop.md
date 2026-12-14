---
status: active
summary: Run delivery on autopilot from idea to outcome with role agents in Herdr panes, idea and outcome records, feature flags, a safety-pattern judge, and a protected main.
last-verified: 2026-11-12
---

# Agent Delivery Loop Plan

## Purpose

Software delivery should run on autopilot so Kore itself can just work for its
user. The loop runs from an idea to an outcome, not to a merge. Merging is
trivial because trunk-based development makes every change declare why it is
safe. Terms follow [`GLOSSARY.md`](../../GLOSSARY.md). Each step reports its
effect against the [Harness Package and Delivery Measurement Plan](8-harness-measurement.md) baseline.

## Current Limits

Merges are by the owner's hand until the judge identity exists (`session spawn`
now hands writer and judge panes their tokens, [Role tokens reach panes through a FIFO handoff](../../docs/domains/factory/decisions/0096-role-tokens-reach-panes-through-a-fifo-handoff.md);
the owner still runs `tools/harness/wizards/identities.sh` and the ruleset sync). The judge and
merge tool are built, but they run under the owner's GitHub identity, so they
do not yet bound anything
([Containment comes from identities and a sandbox, not role guards](../../docs/domains/factory/decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md)).

## Principles

- **One human gate.** A person approves an idea; everything after is
  autonomous.
- **Every change declares a safety pattern.**
- **The queue is the only channel into `orchestrate run`:** GitHub issues,
  labels and comments.

## Step 1: Idea and Outcome Records

### Work

- [x] Add `idea` and `outcome` domains: create `docs/ideas/NNNN-slug.md`, list
      it in `docs/index.md`, and sync it one way to a GitHub issue
      ([Ideas and outcomes are markdown records mirrored to issues](../../docs/domains/factory/decisions/0079-idea-and-outcome-records.md)).
- [x] Record an outcome from its source (live run, journal, eval history,
      experiment comparison) into the markdown and post it to the issue with
      its `outcome:*` label.
- [x] Teach kb-check the idea frontmatter.

### Exit Criteria

- An idea cannot close without an outcome, and a refuted one opens a new idea.

## Step 2: Role Agent Definitions

### Work

- [x] Add agent definitions for concierge, orchestrator, reader, writer and
      judge, each with its default tier in frontmatter
      ([Agent roles run as Herdr panes from agent definitions](../../docs/domains/factory/decisions/0078-agent-roles-run-as-herdr-panes.md)).
- [x] Add guard cases for every capability a role gains, before it gains it.

### Exit Criteria

- `claude --agent <role>` launches each role with its tier, and the eval suite
  covers each role's boundary.

## Step 3: Refiner and Challenger

> **Superseded ([The delivery loop's role set](../../docs/domains/factory/decisions/0117-the-delivery-loop-s-role-set.md)).**
> The Refiner and Challenger were built and then retired: neither was ever
> launched. For harness ideas the auto-approve qualifier stands in for the
> Challenger; for other ideas the `ready-for-agent` label is the only gate. The
> items below record what was built and stay ticked.

### Work

- [x] Add the Refiner (Sonnet, medium) and Challenger (Opus) agent
      definitions.
- [x] The concierge hands raw requests to the Refiner via the person until
      Step 6. The Challenger reviews each refined idea, at most two rounds,
      then the idea goes to a person with any open objections listed.
- [x] The Challenger also reviews new ADRs and plans.
- Known limit: rounds count per `gh` account (the one running `idea challenge`),
  so a different account gets two more; closing that needs a second credential
  no role has.

### Exit Criteria

- A raw request becomes an approved-ready idea with a hypothesis, a measurable
  expected outcome and a likely safety pattern.

## Step 4: Feature Flags and Activation Proof

### Work

- [x] Add a schema-validated `features:` map to environment overlays, off by
      default, read by `kore` and chart values
      ([Live proof gates activation, not merge](../../docs/decisions/0077-live-proof-gates-activation-not-merge.md)).
- [x] Require recorded live proof before a flag turns on in an environment.
- [x] Rewrite the "It just works" rule in AGENTS.md: live proof gates
      activation, except for cluster-facing `no-behaviour-change` changes.

### Exit Criteria

- A flag cannot turn on in an environment without live proof on record.

## Step 5: Judge and Merge

### Work

- [x] Add a `judge` domain whose precheck reports CI, scan, coverage and
      principles-review results, plus hints for the declared safety pattern.
- [x] The judge agent verifies the diff matches the declared pattern and
      merges through the merge tool, or sends the change back to the
      orchestrator with the reason.
- [x] Add a `main` ruleset requiring `check` and `scan`, after asking the
      operator.

### Exit Criteria

- A PR without a declared pattern, or with one its diff does not match, never
  merges.

## Step 6: Orchestrator and Concierge

Next: Merged: queue and escalation counting ([#707](https://github.com/corekraft/kore/pull/707)), orchestrator tracer ([#710](https://github.com/corekraft/kore/pull/710)), loop health in the flow report ([#711](https://github.com/corekraft/kore/pull/711)). Still open: the item that `orchestrate tick --idea <n> --loop` fills the Orchestrator role, whose ledger criterion needs a live or integration run (#197); the item that the person's main session answers status from plans, issues and the ledger and files requests as ideas, which its evals do not yet cover; Step 7 (the [Cohesive Domain Classes Plan](7-cohesive-domain-classes.md) as first workload; the [Cohesive Domain Classes Plan](7-cohesive-domain-classes.md) has no open items, #199 closed). The orchestrator tick was turned off on 2026-11-23 (#1921) and long-running lane sessions replaced it (the [Product Lanes Plan](18-product-lanes.md)); #197 closed on 2026-11-16, after the owner deferred its work on 2026-11-12 until the judge has its own GitHub identity (#336) and metrics agents cannot set (#338). #366, the old handoff, closed on 2026-11-16 as not planned; lane state is kept by the lane coordinator, kore-lanes (the [Product Lanes Plan](18-product-lanes.md)).

### Work

- [ ] `orchestrate tick --idea <n> --loop` fills the Orchestrator role, which no agent does: it
      reads the queue only between pieces of work, and launches readers,
      writers and judges as panes. The tick has been off since 2026-11-23
      (#1921), and #197 is closed, its work deferred by the owner, so this item has no open ticket.
- [x] Writers escalate from Haiku to Sonnet after two judge send-backs, by
      relaunching with different parameters.
- [ ] The person's own main session answers status, loop health and requests
      through `status`, `flow report` and `idea new`, with no agent to do it
      for them; the proof of that is still to be settled.

### Exit Criteria

- An approved idea reaches an outcome with no person driving a step.

## Step 7: First Workload

### Work

- [ ] Run the [Cohesive Domain Classes Plan](7-cohesive-domain-classes.md) through the loop as its first real
      workload.

### Exit Criteria

- The [Cohesive Domain Classes Plan](7-cohesive-domain-classes.md) conversions merge through the judge, and the flow report shows
  where the loop waited.

## Results

Not started.
