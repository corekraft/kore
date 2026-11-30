---
status: active
summary: The terms Suborg tenancy uses in its own sense, from the tenant root, the Organization and Service APIs and the tenant and organization labels to the suborg quota, default deny, reserved suborg names, the cross-file rules, safe removal and teardown; shared terms link to the context map.
last-verified: 2026-11-29
---

# Suborg tenancy glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the app model's service, suborg, suborg namespace, app record and
grant, the flag terms (feature flag, flag manifest, proof run), and the
delivery loop's safety pattern and outcome. No term here is listed under the
context map's
[Terms with two meanings](../context-map.md#terms-with-two-meanings).

A **Reserved name** in Name serving is a hostname label
([its glossary](../name-serving/GLOSSARY.md)); a **Reserved suborg name**
below is a different list. The **Suborg store** and its source namespace are
Secrets' ([its glossary](../secrets/GLOSSARY.md)). Terms marked _proposed_
rest on ADR 0165, which is still `proposed` (#2595).

**Tenant**:
One customer of the shared platform, isolated from every other by namespace in
one cluster (ADR 0037). v1 has one tenant.
_Avoid_: Customer, account, cluster

**Tenant root**:
The `Organization` at the top of a **Tenant**, with no parent; v1's is
`platform`. Its identifier is the value of every namespace's tenant label
(ADR 0038).
_Avoid_: Root org, top organization

**Organization**:
A node in a **Tenant**'s tree, written as an `Organization` object. It
nests under its parent at most four levels below the **Tenant root**, and
services may belong to one at any level (ADR 0038). A suborg is an
Organization one level below the root.
_Avoid_: Org unit, group, team

**Organization API** and **Service API**:
The cluster-scoped Crossplane composite resources `Organization` and `Service`
in `platform.kore.dev`, with their compositions. They own tenant namespaces,
their labels, quotas and policies (ADR 0115, ADR 0037).
_Avoid_: CRD, operator, tenancy controller

**Tenant and organization labels**:
`platform.kore.dev/tenant` and `platform.kore.dev/organization`, the only
identity labels a tenant namespace carries. Each holds a stable identifier,
never a path (ADR 0038).
_Avoid_: Path label, hierarchy label

**Default deny**:
The baseline between tenant namespaces: no traffic from another namespace,
except from the gateway, platform telemetry, probes and DNS, until a grant
opens it (ADR 0037, ADR 0039).
_Avoid_: Firewall, isolation mode

**Grantee**:
The service a grant admits, named `<suborg>/<service>` and identified by its
ServiceAccount, which is named after the service (ADR 0039).
_Avoid_: Client, consumer

**Dedicated tier**:
A vCluster for a **Tenant** that needs its own CRDs or cluster-admin rights.
It is not the default and not offered today; it needs its own ADR (ADR 0037).
_Avoid_: Virtual cluster tenant, private cluster

**Suborg record** _(proposed)_:
The `Organization` manifest of one suborg,
`infra/environments/<env>/organizations/<suborg>.json`, validated by
`kore validate` and applied from git (ADR 0165).
_Avoid_: Organization file, tenant manifest

**Suborg quota** _(proposed)_:
The required requests for cpu and memory, pods and storage in a suborg's
record, rendered as its ResourceQuota and the LimitRange derived from it. It
has no default (ADR 0165, ADR 0037).
_Avoid_: Budget, limits

**Reserved suborg name** _(proposed)_:
A name no suborg may take, because a suborg is named like its namespace:
every namespace the catalog installs, `default`, `internal`, `www`,
`reference`, `platform-configuration`, and any name starting `kube-` or
`kore-` (ADR 0165).
_Avoid_: Reserved name (Name serving's hostname labels)

**Preview namespace** _(proposed)_:
`<suborg>--preview`, the one exception to one namespace per suborg: a preview
inside production. It is why a suborg name is at most 54 characters (ADR 0165).
_Avoid_: Staging namespace

**Cross-file rules** _(proposed)_:
The `kore validate` checks that span records: each service names a declared
suborg, each grant names another existing service, each service's requests fit
its **Suborg quota**, and the quotas together fit the environment's capacity
(ADR 0165).
_Avoid_: Record lint, consistency check

**Safe removal** _(proposed)_:
The rule that deleting a service's record prunes only its workloads, and that a
suborg still holding services or retained data cannot be removed (ADR 0165,
#1557).
_Avoid_: Cascade delete, cleanup

**Teardown** _(proposed)_:
Removing a sandbox suborg whole: one change that removes its record with every
record of its services, and a read-only check that names anything left behind.
Data goes only through the data-removal command and its second opt-in
(ADR 0165, ADR 0003, #1582).
_Avoid_: Purge, wipe

**Service**:
The deployed unit of an application: one name, one suborg, one set of components, one app record. A repository may hold several.
_Avoid_: App (informal only), microservice, workload

**Suborg**:
An organization one level below the tenant root. It is the namespace, quota and trust boundary of its services, the second label of their hostnames, and may be a short-lived sandbox that is torn down whole.
_Avoid_: Team, project, tenant

**Suborg namespace**:
The one namespace a suborg's services share, named exactly like the suborg and owned by the platform, never by Argo CD or a service.
_Avoid_: App namespace, service namespace

**Grant**:
An entry in a service's spec that lets another named service in another suborg reach it. Without one, traffic between suborgs is denied.
_Avoid_: Allow rule, exception
