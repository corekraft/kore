---
status: active
summary: The terms Evidence and activation uses in its own sense, from proof, waivers and clearances to the activation window, its evidence set and the app flag outcome, the flag soak and the proof rehearsal; shared terms link to the context map.
last-verified: 2026-11-29
---

# Evidence and activation glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (feature flag, environment flag, harness flag, flag
manifest, proof run, retirement) and the delivery loop terms (idea, outcome,
safety pattern). A word with another meaning elsewhere is listed as a pair
under [Terms with two meanings](../context-map.md#terms-with-two-meanings):
here _soak_ is the **Flag soak**, _window_ the **Activation window**, and
_outcome_, for an app flag, the **App flag outcome**.

**Proof**:
A confirmed verification outcome recorded for one flag in one environment,
which `harness flag activate` reads before it turns that flag on. Its source is
a live run, an **Owner waiver**, or, for an app flag, a platform window. A test
pass, a merge or CI status is not proof.
_Avoid_: Test result, green build, change evidence

**Owner waiver**:
A **Proof** whose source is the owner's recorded choice to skip a live run,
backed by the URL of the owner's comment. It never claims a live run, `flag
audit` lists it apart, and it does not count in a production environment.
_Avoid_: Override, exception, skip

**Activation**:
Turning one flag on in one named environment through `harness flag activate`,
recorded as a `flag.activated` event labelled `<flag>@<environment>`. Each
environment is activated apart.
_Avoid_: Enable, flip, rollout, release

**Unproven flag**:
A flag that is on in an environment's overlay with no **Proof** for that
environment. `harness flag audit` reports each one.
_Avoid_: Unverified flag, stray flag

**Clearance**:
A release gate's recorded finding that runtime **Proof** covers a flag for
every non-local environment, so `flag activate` may turn it on there without
another run. A design, a plan or CI status never clears a flag.
_Avoid_: Approval, sign-off

**Provenance**:
What a **Clearance**'s proof ran on: the build, the flag wiring and the
exercised path. Without it, evidence freshness answers `inconclusive`.
_Avoid_: Metadata, build info

**Evidence freshness**:
The check that says whether old **Proof** still fits a candidate: `reuse`,
`refresh` with the smallest local check, or `inconclusive` when provenance is
missing. It never grants a **Clearance**.
_Avoid_: Staleness check, cache

**Proof rehearsal**:
The local run of a flag's tests and renders at the head commit that must pass
before the flag takes a **Proof slot**: its flag-off render matches main's and
its flag-on render completes. It never runs anything live.
_Avoid_: Dry run, shadow migration

**Proof slot**:
A place in a kore-vps cluster bring-up, which proves two or three independent
rehearsed flags, each with its own outcome.
_Avoid_: Run queue, lane

**Activation window**:
The period over which the platform reads an app flag's **Evidence set** before
it turns the flag on. A window ends `confirmed`, `refuted` or `inconclusive`,
and missing evidence is never `confirmed`. Not a host's maintenance window.
_Avoid_: Soak, canary

**Evidence set**:
The fixed signals the platform produces and reads in an **Activation window**,
the same for every app. Series an app pushes about itself are not part of it.
_Avoid_: Health check, metrics, change evidence

**App flag outcome**:
The platform-written, append-only record of one **Activation window**'s verdict
and evidence for an app's flag, bound to the signed image digest. It is not an
outcome, which closes an idea.
_Avoid_: Flag proof, verdict

**Flag soak**:
The time a feature flag stays on in every environment it applies to, with no
revert, before it may be retired. Not the soak of a release or a rollout's soak
window.
_Avoid_: Burn-in, soak

**Not-applicable mark**:
A flag manifest entry's list of environments where the flag does not apply,
each with a one-line reason. The flag stays off there and out of the "all on"
count.
_Avoid_: Exclusion, skip list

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

**Proof run**:
A live run that turns one new flag on in an environment from the pull request
that carries it, using only release chart and image locks, to produce that
flag's outcome.
_Avoid_: Test run, canary

**Retirement**:
Deleting a feature flag, its off path and their tests once it has soaked.
_Avoid_: Cleanup, removal
