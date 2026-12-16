---
status: active
summary: The terms App flags uses in its own sense, from the app flag and its state to the rollout and soak window an app declares and the activation stages, audiences and targeting key of a staged flag; shared terms link to the context map.
last-verified: 2026-12-16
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
state and alone turns it on, from live evidence and a recorded outcome. A flag
in an environment overlay is a platform flag, not an app flag.
_Avoid_: Feature toggle, runtime flag

**Flag state**:
The on or off value of each of an app's flags, held by the platform in git and
written only by the platform. A flag with no state is off.
_Avoid_: Flag config, flag value

**Flags file**:
`flags.json` in the directory `/etc/kore/flags` that each of an app's pods
mounts, a JSON object of flag name to boolean rendered from the **Flag state**.
The app re-reads it at most every 30 seconds; a missing or malformed file, or an
unknown flag, reads as off.
_Avoid_: Flag ConfigMap (the object that carries it), subPath mount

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
instead of in one step. An app declares it as staged. The platform alone moves it
from one stage to the next.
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
user. The first stage of every **Staged flag** has one.
_Avoid_: Test user, beta user

**Named group**:
A set of **Named users** that an **Audience** names together. The app never
builds the set.
_Avoid_: Cohort, segment, team

**Percentage bucket**:
The share of users an **Audience** turns the flag on for. A user stays in the
same bucket for the same flag, and a higher percentage keeps every user that was
in at a lower one. It is a share of users, not a split of traffic.
_Avoid_: Traffic split, canary, random sample

**Targeting key**:
The opaque identifier that an app gives the platform's flag reader for the user
who makes a request. The reader uses it to find the user's **Audience**. It
holds no name and no email address. A request with no key is in no **Audience** before the
last stage.
_Avoid_: User id, session id, email

**Flag state version**:
The stamp for one rendering of an app's **Flag state**. A person, an agent or a
check reads it to see which state a running app serves.
_Avoid_: Revision, etag

**Hold**:
A recorded stop that keeps a **Staged flag** at its **Activation stage**. Anyone
may place a hold. Only the flag owner role or the platform agent releases it. The
flag owner role is the lane or role that the `owner` field of `flags.yaml` names.
The owner's `hold all` blocks every stage advance of every flag.
_Avoid_: Pause, freeze, kill switch

**Return**:
The move of a **Staged flag** back to an earlier **Activation stage**, or to
stage 0. A return carries its reason. A refuted flag starts again only after a
recorded retry.
_Avoid_: Rollback, revert

**Return notice**:
The entry on the rollout ticket that asks for a **Return** after a refuted
verdict. It is not the command that starts a stage.
_Avoid_: Return request

**Return entry**:
The line in a **Stage record** that names a **Return record** and its reason. It
never changes the verdict.
_Avoid_: Rollback entry

**Return record**:
The entry on the rollout ticket that records one **Return** and its reason. A
**Return** needs one.
_Avoid_: Rollback log
