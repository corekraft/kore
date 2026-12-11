---
status: proposed
summary: A harness flag that applies to local turns on in local with no verification outcome, so its outcome can be measured.
date: 2026-12-11
last-verified: 2026-12-11
---

# Local turns a harness flag on to measure it

Source: [harness flag activate turns a flag on in local without an outcome, so it can be measured](https://github.com/corekraft/kore/issues/3032)

Refines the activation rule of [Local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md) and the live-proof gate of [It just works](../../../../AGENTS.md#platform). It keeps the rule for every environment other than local, and for every flag that is not a harness flag.

## Context

A harness flag measures something that can only be seen with the flag on: a re-review finding rate, or reviews per pull request. The activation command refused a flag in local until a confirmed verification outcome was recorded for it. That outcome could come only from a measurement with the flag on, so the flag could never be measured. The workarounds spent the owner's time without proving more than the measurement window would.

The owner decided on 2026-12-01 that turning a flag on in local is not gated by a recorded outcome, so that it can be measured. The outcome gates what comes after local.

## Decision

- **Scope.** A flag whose manifest entry is `kind: harness`, in the local overlay, that is not in a production environment, turns on with no verification outcome. The owner's decision covers local in general. This record narrows it to harness flags. A feature flag in local is turned on only with an outcome, because a feature flag turned on unproven could break `kore local up`, which must converge on the first run. Extending the rule to feature flags needs its own decision.
- **Refusals stay.** Every other gate stays: the flag must be declared in the overlay, its required flags must be on, and the flag must not be retired. A live run that was refused, for example because its charts differ from the release lock, still refuses. A refused run is evidence against the flag, not missing evidence. Any other environment still refuses without a confirmed outcome.
- **The event names the proof.** A measured activation records a `flag.activated` event with the proof `measurement` and no idea. The event's proof field is allowed only on that kind. An activation with an outcome records its idea, as before.
- **Audit reports, and does not fail.** `flag audit` lists a harness flag that is on in local with no outcome under `measuring`, and the pass line names it as not a violation. Every other flag with no outcome still fails.
- **Leaving local still needs the outcome.** Retirement of a flag still needs a confirmed outcome in local, so a measured flag cannot retire on its activation alone.

## Consequences

- A harness flag can start its measurement window in local without an owner waiver or a throwaway live run.
- Feature flags are unchanged. Extending this rule to them is a separate decision, and it must say how a failed `kore local up` names the flag that was just turned on.
- A measured flag is visible in `flag audit` as measuring, so the report can tell it from a proven flag.
- The first use, turning a harness flag on to start its measurement window, is a separate step after this record is merged. It is not part of this decision.
