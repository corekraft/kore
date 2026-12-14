---
status: active
summary: The terms App release pipeline uses in its own sense, from the delivery ApplicationSet and the record digest to the bump, its checklist, the revert and the delivery queue; shared terms link to the context map.
last-verified: 2026-11-29
---

# App release pipeline glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the app model terms (service, app record), the flag terms (feature
flag, flag manifest, proof run) and the work graph's merge queue. A word with
another meaning elsewhere is listed as a pair under
[Terms with two meanings](../terms-with-two-meanings.md). This
domain reads _candidate_ in Images' sense, an image digest built and signed but
not yet deployed, and _soak window_ in App flags' sense.

**Delivery ApplicationSet**:
The Argo CD ApplicationSet in `infra/charts/golden-path-delivery` that generates
one Application per registered service from git. Kore installs it and never
applies what it generates.
_Avoid_: App of apps, deploy job

**Template digest**:
The release lock's digest for a golden-path template image (`static-frontend`,
`kotlin-bff`). A service whose release file names no digest runs it.
_Avoid_: Default image, base tag

**Record digest**:
The signed digest of one component that a service's release file names. When
present, the **Delivery ApplicationSet** deploys it in place of the
**Template digest**.
_Avoid_: Image tag, lock digest

**Release file**:
The half of an app record that says what runs: the signed digest of each
component and the on or off state of each flag. Only the platform writes it.
The other half, the spec file, is defined in the
[root glossary](../../../GLOSSARY.md#app-model).
_Avoid_: Lock, deploy file

**Delivery pass**:
One run of the platform's delivery step for one app: poll its repository for a
candidate, verify it, have Images copy it into the vps registry, open a
**Bump**, run the
**Bump checklist**, then watch the deploy.
_Avoid_: Pipeline run, CD job

## Bumps and the delivery queue

**Bump**:
The platform's pull request that points one app record at a candidate's digest.
It changes only the digests and attestation references of that record, and
never a flag state. A newer candidate supersedes a queued one
([The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md)).
_Avoid_: Deploy, promotion

**Bump checklist**:
The fixed list of checks a **Bump** or a **Delivery revert** must pass before it
merges, with no agent pane and no person. A failed item leaves the pull request
open and names the item.
_Avoid_: Review, approval

**Dark deploy**:
Rolling a candidate out with every flag it introduces off, so the new code runs
and the new behaviour does not.
_Avoid_: Silent deploy

**Revert window**:
The time a merged **Bump** has to become Synced and Healthy before it is
reverted: 15 minutes by default. It may be raised for one app, never lowered.
_Avoid_: Timeout, soak window

**Delivery revert**:
The `git revert` pull request of a **Bump** whose deploy missed its **Revert
window**. It returns the record to a digest that already ran and was verified,
and leaves the schema as it is.
_Avoid_: Rollback, Helm rollback

**Rejected list**:
The digests in a release file that a **Delivery revert** wrote. A digest on it
is never bumped again, and only a revert adds to it.
_Avoid_: Blocklist, denylist

**Delivery queue**:
The one queue per app that orders its **Bumps**, flag state changes and
**Delivery reverts**. A revert and a flag turned off go first, a bump next, and
a flag turned on waits while a bump is in flight or being watched. Not the merge
queue, which orders pull requests into main.
_Avoid_: Merge queue, release train

## App repository and spec file

**App repository**:
The repository an application's source lives in, outside the Kore repository. It holds source, a build file and the application's declarations, never manifests.
_Avoid_: App repo mirror, source mirror

- [App record](../app-model.md): shared (context map)

**Spec file**:
The half of an app record that says what a service is and may do: its suborg, repository, components, resources, grants, hostnames and gateway.
_Avoid_: Service definition
