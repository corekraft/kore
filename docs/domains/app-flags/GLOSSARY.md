---
status: active
summary: The terms App flags uses in its own sense, from the app flag, the flagger and its state to the rollout and soak window an app declares and the activation stages, audiences, holds and changes of a staged flag; shared terms link to the context map.
last-verified: 2026-12-19
---

# App flags glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the flag terms (feature flag, environment flag, harness flag, flag
manifest, proof run, retirement) and the app model terms (service, app record).
A word with another meaning elsewhere is listed as a pair under
[Terms with two meanings](../terms-with-two-meanings.md).

**App flag**:
A flag an application declares in its own repository (name, default off, owner,
safety pattern) and reads at run time. The platform alone holds its on or off
state in the **Flagger** and alone turns it on, from live evidence and a
recorded outcome. A flag in an environment overlay is a platform flag, not an
app flag.
_Avoid_: Feature toggle, runtime flag

**Flagger**:
The app that holds the **Flag state** of every app flag in an environment. It
answers an app's question about one flag for one user. One runs in each
environment. It is not a platform flag and it has no flag of its own.
_Avoid_: Flag server, flag backend, flag store, Flag service (the old name)

**Flag state**:
The stage, the percentage and the **Audience** of each of an app's flags, held
by the **Flagger** and changed only through its calls. A flag with no
state reads off.
_Avoid_: Flag config, flag value

**Flag revision**:
The counter of a flag that rises with each change to its stage. A call that
changes a stage names the revision it read, and the service refuses it when the
revision is old.
_Avoid_: Etag, version

**App flags manifest**:
The `flags.yaml` in an app's repository that declares each **App flag**: its
name prefixed by its service, default off, owner, safety pattern, expiry and
**Rollout**. The platform workflow attests it as `flags-manifest`. Not the
shared flag manifest, which declares the platform's own flags.
_Avoid_: Flag manifest, flag registry

**Flag expiry**:
The date an app declares for each flag, after which the flag warns in the eval
result and in the owner digest until it is retired or extended. It never fails a
release.
_Avoid_: Deadline, TTL

**Rollout**:
How an **App flag** is exposed in a controlled way: a kind (flag, canary or dark
launch), the criteria that must hold and a **Soak window**, all declared by the
app. Evidence and activation turns the flag on only when a rollout's criteria
hold (#1524). Not a rollout run, which brings an environment to a release.
_Avoid_: Release, launch

**Soak window**:
The time a **Rollout** must hold its criteria before the platform acts on it,
set per rollout and as short as hours. Not the soak before a contract release
(Database change safety's **Soak window**) or a flag soak.
_Avoid_: Bake time, cooldown

**Staged flag**:
An **App flag** that reaches users through the **Activation stages** in order
instead of in one step. An app declares it as staged. The **Flagger** moves it
from one stage to the next, and only on a call from the platform agent.
_Avoid_: Gradual flag, progressive flag, canary flag

**Activation stage**:
One step of a **Staged flag**, named by its **Audience**. The order is one named
user, one named group, a percentage of users, all users. Stages 1 to 4 are these
four audiences in order.

Stage 0 is the state before stage 1. Every user reads the flag off in it. Its
stage record is the baseline for the control group.

The next stage starts after the proof of the stage before it. Not a step of a
rollout run through environments. Each environment repeats the four stages.
_Avoid_: Phase, ring, wave

**Audience**:
The users a **Staged flag** is on for in one **Activation stage**: a **Named
user**, a **Named group**, a **Percentage bucket** or all users. A user outside
the audience, and a caller that gives no **Targeting key**, gets the flag off
until the last stage.
_Avoid_: Segment, cohort, target

**Named user**:
One user an **Audience** names by the **Targeting key** the app gives for that
user. The first stage of every **Staged flag** has one. The service keeps only a
keyed hash of the key, with an end time of 30 days at most.
_Avoid_: Beta user

**Named group**:
A set of **Named users** that an **Audience** names together. The app never
builds the set. Each member has an end time of 30 days at most.
_Avoid_: Cohort, segment, team, demograph

**Percentage bucket**:
The share of users an **Audience** turns the flag on for. A user stays in the
same bucket for the same flag, and a higher percentage keeps every user that was
in at a lower one. It is a share of users, not a split of traffic.
_Avoid_: Traffic split, canary, random sample

**Targeting key**:
The opaque identifier that an app gives the **Flagger** for the user who
makes a request. The service uses it to find the user's **Audience**. It holds
no name and no email address. A request with no key is in no **Audience** before
the last stage. The service never stores it in the raw form.
_Avoid_: User id, session id, email

**Hold**:
A recorded stop that keeps a **Staged flag** at its **Activation stage**. A hold
covers one flag, one app or every flag (`hold all`). Anyone may place a hold on a
flag or an app.

Release follows the role table of the flagger decision. A lane agent
releases only a hold that a lane agent placed. Only the owner's comment ends
`hold all`. The flag owner role is the lane or role that the `owner` field of
`flags.yaml` names. The owner's `hold all` blocks every stage advance of every
flag, and a **Restore** may turn a flag on again only up to its **Hold ceiling**.
_Avoid_: Pause, freeze, kill switch

**Hold ceiling**:
The stage and the percentage that a flag had at the start time of a `hold all`.
A **Restore** never goes past them. A flag that was off at that time has
ceiling 0.
_Avoid_: Limit, cap

**Return**:
The move of a **Staged flag** back to an earlier **Activation stage**, or to
stage 0. A return carries its reason. The service records it as a **Change row**, which the
stage-record decision calls the return record. A refuted flag starts again only
after a recorded retry.
_Avoid_: Rollback, revert

**Restore**:
The move of a **Staged flag** up again while `hold all` stands. The stage must
be one that the flag had before, and it must not pass the **Hold ceiling**. A
restore needs no new stage record and no new stage clock.
_Avoid_: Re-enable, resume

**Undo**:
One call that reverses the latest change of one flag. It adds a **Change row** of
kind `undo` and deletes nothing.
_Avoid_: Rollback, revert

**Change row**:
The row of the table `changes` that records one change of a flag. It holds who,
when, why, the proof and the hash of the row before. The service never updates
or deletes it. A **Return** and an **Undo** are change rows.
_Avoid_: Audit log, history entry

**Open notice**:
The return notice of the stage-record decision: a stage record with the verdict refuted that no later **Return**, **Undo** or
retry names. It asks for a **Return**. A view of the service lists each one.
_Avoid_: Return request

**Stage clock**:
The time that a stage must last. It starts at the commit time of the change plus
the 30 seconds that an app may keep an old answer. The service returns the start
as `clock_starts_at`.
_Avoid_: Timer, soak

**Test user**:
A user that exists for one proof on kore-nonprod only. It has the least role, a
random password and an end time. The proof deletes it. A proof names it by
the first 12 characters of its `subject_ref`.
_Avoid_: Fixture user, beta user

**Source marker**:
The field `source` of a flag in `flags.yaml`. It says where the state lives:
`file` until the contract step of the flag, then `service`.
_Avoid_: Mode, migrated flag
