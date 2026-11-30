---
status: active
summary: The terms App flags uses in its own sense, from the app flag and its state to the rollout and soak window an app declares; shared terms link to the context map.
last-verified: 2026-11-29
---

# App flags glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the flag terms (feature flag, environment flag, harness flag, flag
manifest, proof run, retirement) and the app model terms (service, app record).
A word with another meaning elsewhere is listed as a pair under
[Terms with two meanings](../context-map.md#terms-with-two-meanings).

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
