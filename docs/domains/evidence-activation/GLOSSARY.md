---
status: active
summary: The terms Evidence and activation uses in its own sense, from proof, waivers and clearances to the activation window, its evidence set and the app flag outcome, the flag soak, the proof rehearsal and the stage record, treated users and control group of a staged flag; shared terms link to the context map.
last-verified: 2026-12-19
---

# Evidence and activation glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (feature flag, environment flag, harness flag, flag
manifest, proof run, retirement) and the delivery loop terms (idea, outcome,
safety pattern). A word with another meaning elsewhere is listed as a pair
under [Terms with two meanings](../terms-with-two-meanings.md):
here _soak_ is the **Flag soak**, _window_ the **Activation window**, and
_outcome_, for an app flag, the **App flag outcome**.

**Proof**:
A confirmed verification outcome recorded for one flag in one environment,
which `harness flag activate` reads before it turns that flag on. Its source is
a live run that records a runtime proof, an **Owner waiver**, or, for an app
flag, a platform window. A test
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
before the flag takes a **Proof slot**: its flag-off render matches main's,
leaving out the field values that two renders of main vary in (those are left
out and not checked), and its flag-on render completes. It never runs anything
live.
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

- [Flag manifest](../flags.md): shared (context map)

- [Feature flag](../flags.md): shared (context map)

- [Environment flag](../flags.md): shared (context map)

- [Harness flag](../flags.md): shared (context map)

- [Proof run](../flags.md): shared (context map)

- [Retirement](../flags.md): shared (context map)

**Stage record**:
The platform's record of one **Activation stage** of a staged app flag, posted
to the flagger and stored in its table `stage_records`. It holds
the stage, the verdict, and the counts of **Treated users** and **Control group**
users and of the bad users in each. The verdict has one of three values:
confirmed, refuted or inconclusive.

It holds counts and never the identity of a user. Its verdict comes from the
runtime proof of the stage. The counts are information and do not hold the next
stage. The next stage starts only after it
([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md)). It is not an **App flag outcome**.
_Avoid_: Stage log, rollout report

**Treated users**:
The users for whom a staged app flag was on during one **Activation stage**. The
platform works out the group. It never takes the group from what the app
reports.
_Avoid_: Test group, exposed users

**Control group**:
The users of the same app in the same period for whom the staged flag stayed
off. At the all-users stage the control group is the stage 0 record. The stage
record holds the counts of both groups as information. The comparison does not
hold the next stage.
_Avoid_: Baseline, holdout, A/B group
