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
