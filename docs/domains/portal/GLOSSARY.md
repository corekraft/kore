---
status: active
summary: The terms Operator portal and GitOps uses in its own sense, from the operator portal and the platform organization to Argo CD, its Applications, the configuration phase, the chart digest and the configuration handover; shared terms link to the context map.
last-verified: 2026-11-30
---

# Operator portal and GitOps glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the app model's **Service**, the flag terms (feature flag,
environment flag, flag manifest, proof run) and the delivery loop's safety
pattern, all in the [root glossary](../../../GLOSSARY.md#app-model) and its
[flags section](../../../GLOSSARY.md#flags-and-production). Two words it uses
also mean other things elsewhere, and each is read in this domain's sense:
_application_ (an Argo CD Application here, not an app record) and _operator_
(a platform operator here, not a Kubernetes operator).

**Operator portal**:
The platform organization's Backstage, which its operators sign in to and read
through: the services, their Argo CD view and the clusters, as the operator.
_Avoid_: Developer portal, dashboard, console

**Platform organization**:
The organization the platform runs for itself. Its Backstage and Argo CD live in
it, apart from the tenant organizations' services (ADR 0111).
_Avoid_: Platform tenant, root tenant

**Platform operator**:
A person in the `platform-operators` Keycloak group. They may ask the operator
portal for the Argo CD view and may change the platform Argo CD (ADRs 0043 and
0180). The word means this here, not a Kubernetes operator.
_Avoid_: Admin, tenant admin, operator (alone)

**Backstage**:
The developer and operator portal the platform runs, with the Kubernetes plugin
that reads the clusters and the Argo CD view. This domain runs it; each service's
entry in its catalog is a **Catalog entity**.
_Avoid_: Portal UI, service catalog app

**Catalog entity**:
A Backstage component for one delivered **Service**, found by its label
`app.kubernetes.io/part-of=<service>` (ADR 0180). It is Backstage's record, not
the **App record**.
_Avoid_: Service record, catalog item

**Argo CD**:
The GitOps controller that syncs an Application's chart into its namespace. The
platform runs one for the platform organization, installed in the core phase
(ADR 0043).
_Avoid_: Flux, deployer, pipeline

**Argo CD Application**:
The Argo CD object that binds one release to its chart digest and namespace. `kore`
creates one for each Argo CD-owned release; it is not the **App record** or a
**Service**.
_Avoid_: App, deployment, release

**Argo CD-owned release**:
A catalog release whose `owner` is `argocd`, so `kore` creates its Application
and never runs Helm on it (ADR 0043).
_Avoid_: GitOps release, Helm-free release

**Early phase**:
The bootstrap, core and observability releases, which `kore` installs through
Helm and keeps (ADR 0043).
_Avoid_: Bootstrap step, core step

**Configuration phase**:
The releases that follow the early phases and that Argo CD owns: `opa-authorizer`,
`kore-postgresql-api`, `kore-policy-templates`, `kore-policy-constraints`,
`kore-local-tls` and `kore-platform-config` (ADR 0043). The image policy is not
in it.
_Avoid_: Config step, second phase

**Configuration chart**:
The Helm chart of one configuration-phase release, published to the platform
registry and recorded in the platform chart lock.
_Avoid_: Values file, manifest

**Chart digest**:
The `sha256:` digest of a configuration chart in the platform registry. Argo CD
syncs the digest, never a tag or a version (ADR 0043).
_Avoid_: Chart tag, chart version, pinned version

**Sync**:
Argo CD's reconciliation of an Application to the chart digest it declares. It is
not a **Rollout run**, which the root glossary defines.
_Avoid_: Deploy, apply

**Configuration handover**:
The one-time move of a configuration release from Helm to Argo CD, behind
`platform-argocd-delivery`. The amendment to ADR 0043 describes it and is not yet
accepted (see the charter's open questions). This is a different thing from the
root glossary's **Handover**, which passes a case between sessions.
_Avoid_: Migration, cutover, takeover

**Argo CD view**:
The read-only list of Applications and Deployments that the operator portal shows
for a delivered service, read through its read-only account (ADR 0180).
_Avoid_: Argo UI, Argo dashboard

**Read-only account**:
The service account the operator portal reads the Argo CD view with. Its
ClusterRole gets and lists Applications and Deployments and nothing else (ADR 0180).
_Avoid_: Service token, admin account

**Platform configuration chart**:
`kore-platform-config`, the chart that renders the platform's shared configuration:
its namespaces, its secret store, its backup facts and its gateway and mesh
templates. This domain owns the chart's namespace, secret-store and backup-facts
templates; the gateway and mesh templates belong to their domains.
_Avoid_: Platform config (alone), base config

## Terms this domain shares

The shared terms are linked from the [context map](../context-map.md#shared-terms);
this domain uses them in their shared sense. See the root glossary's
[app model](../../../GLOSSARY.md#app-model) for **Service** and
[flags and production](../../../GLOSSARY.md#flags-and-production) for the flag terms.
