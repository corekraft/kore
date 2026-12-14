---
status: accepted
summary: A feature flag becomes eligible for retirement once it is on in every environment its manifest entry lists, each with its own outcome, for a soak with no revert; retirement is one contract-step pull request that deletes the flag, its off path and their tests, written through a harness flag retire tool built in PR #2093.
date: 2026-11-30
last-verified: 2026-12-02
---

# ADR 0149: A feature flag retires after it soaks on in every environment it applies to

Source: [issue #1479](https://github.com/corekraft/kore/issues/1479), grilled against the owner interview record in [issue #1478](https://github.com/corekraft/kore/issues/1478) (decision 1).

Refines: [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md), which says removing a flag is part of the contract step but gives no rule, and [The judge precheck accepts a contract once its expand step is proven](../../factory/decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md).

## Status

Accepted on 2026-11-30 by the owner on [issue #2559](https://github.com/corekraft/kore/issues/2559), with its refinement of 2026-11-28, and confirmed again on 2026-12-02. The soak length and the flag-off gap stay open, as the ADR says. Proposed 2026-11-20.

## Context

Flags that stay on everywhere keep their off path, its tests and the conditionals in charts and code for ever. The owner decided that once vps v1 has soaked, flags that are on everywhere they apply become permanent: the flag, its off path and their tests are deleted. This is not v1 work (`horizon:then`).

## Decision

- **Eligibility** is read from the flag manifest ([A flag manifest declares each flag's kind, environments and prerequisites](0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)). A feature flag is eligible when it is on in every environment its entry lists, each with its own recorded outcome, for the soak after the latest of those activations, with no revert and no flag-off event for it in the ledger in that window. Environment and harness flags are never eligible.
- **Retirement is one contract-step pull request.** Its expand steps are the activations ([The judge precheck accepts a contract once its expand step is proven](../../factory/decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md)). It deletes the flag from every overlay and from the manifest, the code constant and its off path, the chart conditionals, the off-path tests, and any spec that lists the flag.
- **The `flag retire` command owns the write.** It refuses an ineligible flag, removes the overlay and manifest entries, records a `flag.retired` ledger event and prints every remaining reference to the name for the writer to delete. Recorded outcomes stay: ledgers are append-only.
- **Built.** The tool was built in [PR #2093](https://github.com/corekraft/kore/pull/2093) (issue #1502), so `flag retire` exists now and reads the rule as the refinement of 2026-11-28 below says. This ADR fixes the rule so no flag is added without an entry the rule can read.

## Consequences

- A retired flag cannot be turned off again as a rollback; after retirement the way back is a revert of the retirement pull request.
- Contract steps wait for the soak, as the owner's rollback decision says.
- `harness flow ladder` keeps a live capability counted after its flag is turned off by hand, because the ledger has no flag-off event, as the flow ladder help and its stated limits already say (`tools/harness/src/cli/flow-ladder-command.ts`, line 55). A flag-off event stays a later choice, once turning flags off is routine ([issue #2514](https://github.com/corekraft/kore/issues/2514)).

## Open owner decisions

- **The soak length.** The record gives none and no ADR or plan sets one. Proposal: 14 days. Nothing depends on it before `horizon:then`.

## Refinement 2026-11-28: how `flag retire` reads the eligibility rule

Source: [issue #1502](https://github.com/corekraft/kore/issues/1502), built in [PR #2093](https://github.com/corekraft/kore/pull/2093).

Building the tool fixed three readings of the eligibility rule above.

- **Any revert since the latest activation stands in for the per-flag "no revert and no flag-off event" check, and fails closed.** The ledger has no kind that records a flag being turned off, and its revert kinds (`main.revert`, `harness-change-reverted`) do not say which flag a revert touched. So the per-flag check cannot be read as written. Any `main.revert` or `harness-change-reverted` event at or after the latest `flag.activated` refuses the retirement. Why: refusing on a revert that may not concern the flag costs at most one more soak, while missing one that does would make a rolled-back flag permanent. The gap: a flag turned off by hand records no event, so an off spell inside the window goes unseen. Only the check that the flag is on in each overlay at retirement time sees it. Closing that gap, for example with a flag-off ledger kind, is left to the owner.
- **"Every environment its entry lists" means `applies` minus `notApplicable`** ([A flag manifest declares each flag's kind, environments and prerequisites](0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md)). Why: a not-applicable environment keeps the flag false by design and refuses to turn it on. Counting it would make the flag never eligible.
- **The soak length is configuration in `.claude/harness.json` as `retireSoakDays`,** a whole number of days, at least 0, read through `flow/cost-config.ts`, the parser that owns that file. A config without it refuses the retirement; no length is assumed in code. The value is the proposed 14 days, and the length is still the open owner decision above. Why: the length is an open decision, so it cannot be fixed in code. It is not in `infra/catalog/flags.yaml` because the precheck treats catalog paths as cluster-facing. The harness config is tooling ([The judge precheck treats developer tooling as no behaviour change](../../factory/decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)).
- **The soak clock starts at the latest `flag.activated` event** across the environments the flag applies to. Why: `harness flag activate` is the only way a flag turns on, and that event is its record. Taking the latest one means every environment has soaked the full length.

## Refinement 2026-12-10: a flag that applies to local retires on its local proof

Source: [Retire a feature or harness flag as soon as it is proven in local](https://github.com/corekraft/kore/issues/3894), decided by the owner on 2026-12-08.

For a feature or harness flag that applies to `local`, the rule above is replaced by [A feature or harness flag retires once it is proven and activated in local](0252-a-feature-or-harness-flag-retires-once-it-is-proven-and-activated-in-local.md). That rule has no soak and reads no other environment. Environment flags stay out, as above. Under that rule a retired harness flag is not removed: its manifest entry is marked `retired: true` and its local overlay entry stays `true`, as the rule's own record says.

The new rule starts only while the `flag-retire-local` harness flag is on in the local overlay. The flag is off in local when this refinement is written. With it off, `harness flag retire` applies the rule of this record unchanged. A flag that does not apply to `local` keeps this rule in every case.
