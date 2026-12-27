---
status: accepted
summary: With proof-run-gate on in the local overlay, flag activate refuses a confirmed live run whose shared run, named by its Run line, holds a refuted or inconclusive verification, and names the failed flag, its record and the next step. The gate changes activation only; the other readers of a record of a failed run are listed below and still count it.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0247: A failed shared live run stops its other flags from activating, behind proof-run-gate

Source: [Raise live-proof capacity from 20.5 a week: batch flags in one run or add a proof environment](https://github.com/corekraft/kore/issues/4232#issuecomment-7571477957), the advisor's build-scope decision for one gate behind a flag that is off, and [Flag activate refuses a record from a failed shared run, behind proof-run-gate](https://github.com/corekraft/kore/issues/4288).

Refines: [Live proofs run on kore-vps, top cross-domain products first](../../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)

## Status

Accepted on 2026-12-10 by the advisor's build-scope decision. The flag `proof-run-gate` is declared for local only and is off there.

`harness flag activate` reads `proof-run-gate` (off by default) through the run-gate module once [Flag activate refuses a record from a failed shared run, behind proof-run-gate](https://github.com/corekraft/kore/issues/4288) is delivered by the pull request that wires the gate: with the flag on, the activation scan asks the gate only when a shared run has failed, and refuses a confirmed record of that run. Only the refusal wording is left for a later pull request, which changes the message and nothing else. The flag stays off in local until a recorded outcome turns it on.

## Context

A shared live run proves two or three flags at once. Until now `harness flag activate` read each confirmed record on its own, so a flag whose record was confirmed in a run where another flag was refuted still turned on. A failed flag gives no reason to trust the other flags of its run.

## Decision

- **One gate, behind a flag that is off.** With `proof-run-gate` on in the local overlay, `harness flag activate` takes no confirmed live run whose `Run:` line names a shared run that holds a verification record refuted or inconclusive.
- **The refusal names the failed flag, its record and the next step:** run each flag again under a new run name. It writes nothing: no overlay change and no ledger event.
- **A new run name counts.** A confirmed record of the same flag under a different run name is taken as usual.
- **With the flag off, nothing changes.** `flag activate` takes the same records as before, and so does a record with no `Run:` line.
- **No writer here.** The outcome writer does not write a `Run:` line yet. The Factory product owns `harness outcome record`; until it writes one, the line is set in test records only.

## What the gate does not change

The gate sits on the activation path alone. Each reader below was checked in the code and still counts a confirmed record of a failed run:

- `harness flow constraint` counts its dated proofs, not the activation scan.
- A release-gate clearance of local proof is read by its own clearance lookup, which the gate does not touch.
- `harness flag progress` and the flag retirement facts count recorded proofs.
- The judge precheck calls the activation scan without the gate.
- The loop tick counts recorded proofs and live-run flags.
- `harness flag audit` and the capability source find proofs without the gate.

A later decision may bring the clearance lookup under the gate. Until then a clearance of local proof is taken as before.

## Limits

The gate cannot see a failed flag that has no record, or a record with no `Run:` line. Each flag of a run must have its own record, the failed one included, for the gate to refuse the rest.

## Consequences

- Each bring-up proves two or three independent flags, as [Live proofs run on kore-vps, top cross-domain products first](../../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md) allows. A failed flag is run again alone under a new run name.
- Every flag of the run is recorded, the failed one too, so the gate can see the failure.

## The advisor's build-scope decision, 2026-12-10

The advisor decided the build scope for [Raise live-proof capacity from 20.5 a week: batch flags in one run or add a proof environment](https://github.com/corekraft/kore/issues/4232#issuecomment-7571477957).
Its ruling builds the gate above. It also asks the Factory product for `harness outcome record --run <name>`, with a contract test under `tools/harness/integration/contracts/evidence-activation/`. The rest waits:

- **No batch record step.** The factory builds no step that writes one outcome
  record for each flag from a batch file. [The challenger's verdict](https://github.com/corekraft/kore/issues/4261#issuecomment-7571285718)
  found that such a step can confirm one flag from the run of another. It also
  does not fit the outcome writer, which the Factory product owns.
  [Decision: Does the factory build a batch record step, behind a harness flag that is off, for a shared live run?](https://github.com/corekraft/kore/issues/4261)
  stays open.
- **Each flag of a bring-up has its own record.** Two or three independent flags
  are proven in one bring-up, as
  [Live proofs run on kore-vps, top cross-domain products first](../../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)
  allows. Each flag gets its own record, written from a clean checkout at the
  proven commit, and the failed flag gets one too.
- **A queue command and a runner on kore-vps wait.** Both wait for a later
  decision, taken after the times exist. Time each batch step. Put the times on
  [Raise live-proof capacity from 20.5 a week: batch flags in one run or add a proof environment](https://github.com/corekraft/kore/issues/4232).
- **The target is not met.** The target of 60 proofs a week is not met by this
  build, because nobody has timed a batch step yet. The issue stays open after
  the gate merges.

## Refinement, 2026-12-27: the judge applies the run gate to an entry's proof

For a flip that has an entry in `infra/activations.yaml`, the judge precheck picks the proof with the run gate of `flag activate`. It refuses the entry when the gate refuses the proof that the entry names, or when the pick names another proof. The entry names the proof that `flag activate` takes, so the gate applies to it. The refusal names the proof on the head, or says that no proof counts, and asks for a rerun under a new run name.

This replaces the judge bullet in "What the gate does not change" for a flip with an entry. A flip with no entry is not refused by the gate. The judge lists it as an audit item.

On `origin/main`, the judge precheck of the activation pattern refused each change of `infra/activations.yaml`. Thus, this gate refuses no change that `origin/main` accepted. The judge now accepts a change to `infra/activations.yaml` whose new entries name the confirmed proof that the gate picks, which `origin/main` refused. The run gate in `flag activate` is the same code as on `origin/main`.

## Refinement, 2026-12-27: the new refusals of the judge, and their audit items

This refinement sorts each refusal that the judge adds, against `origin/main`. A refusal that `origin/main` already makes for the same change is not new. A new refusal starts as an audit item. [The judge precheck treats developer tooling as no behaviour change](../../factory/decisions/0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md) and [Guardrails change automatically and activate with approval](../../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md) require audit first.

Refusals that stay refusals, and are not new, because `origin/main` refuses every change to `infra/activations.yaml`:

- An entry that names a proof other than the confirmed outcome on the head.
- An entry whose proof does not count on the head.
- An entry for a flip, when the judge cannot read the run gate of that flip.
- An entry that the records check refuses, for example one with no activation time.

An invalid entry is still refused, as on `origin/main`. The stack accepts only a valid entry, which `origin/main` refuses.

Audit items, not refusals. The reason is the same for each: `origin/main` accepts the turn-on, so a refusal would stop a change that `origin/main` accepts.

- A production turn-on with no entry, where the judge cannot read the run gate, or cannot list the overlays. `origin/main` has no entry check. The judge lists it under `judge-activation-entry`. The item names the source of the error, and its fix.
- An overlay where the judge cannot read the features map, under feature-flagged or under a pattern other than none. `origin/main` refuses such an overlay under none only. Under feature-flagged and the other patterns, `origin/main` does not refuse it.
- An overlay listing that the judge cannot read, under a pattern other than feature-flagged or none. `origin/main` reads no overlay under those patterns.

Under none, the judge refuses an unreadable overlay and an unreadable listing, as `origin/main` does. Under feature-flagged, the judge still stops the run on an unreadable listing, as `origin/main` does. The judge lists the two audit items under `judge-production-turn-on`. Each item names the path or the listing that the judge cannot read, and its fix.
