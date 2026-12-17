---
status: active
summary: The terms the Kore API uses in its own sense, from tenant state and tenant object to the resource layer, the task layer, the operation catalog, self-service registration and the rendered chart; shared terms link to the context map.
last-verified: 2026-12-12
---

# Kore API glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the app model's service, suborg, grant and app record, and the
delivery loop's safety pattern. No term here is listed under the context map's
[Terms with two meanings](../terms-with-two-meanings.md).

**Tenant state**:
The records of one tenant's services, databases, names, grants and secret
references, kept as data in the Kore API's PostgreSQL database. It is the only
source of truth for those objects; the Kore repository keeps the platform's own
state and the record of each suborg the platform starts.
_Avoid_: Config, inventory, records

**Tenant object**:
One object of the tenant state in the form its CRD defines: a `Service`, a
database claim, a hostname claim, a grant or a secret reference. Each lives in
the namespace of its service, except the cluster-scoped Organization.
_Avoid_: Manifest, resource (in the sense of a cloud resource)

**Per-service namespace**:
The namespace of one service, named `<service>-<suborg>-<environment>`, which
carries the tenant, organization, product and team labels. It is proposed: the
spec would give each service one, in place of the one
[suborg namespace](../context-map.md#shared-terms) its suborg's services share.
_Avoid_: Team namespace, app namespace

**Resource layer**:
The apply, get and delete calls of the Kore API on tenant objects in their CRD
shape. Systems and the delivery loop use it, and it is the escape hatch.
_Avoid_: Low-level API, raw API

**Task layer**:
The verbs a person, an agent or a pipeline calls, such as `app create`,
`service deploy`, `db add`, `name claim`, `grant`, `secret ref`, `promote`,
`status` and `teardown`. Each one ends in a resource apply.
_Avoid_: Command, action

**Operation catalog**:
The one list of operations from which the CLI commands, the MCP tools and the
REST endpoints are generated, so the three stay the same.
_Avoid_: API spec, schema

**Self-service registration**:
An app repository registering its own services, databases, names, grants and
secret references through the task layer, without a change to the Kore
repository.
_Avoid_: Onboarding, auto-registration

**Rendered chart**:
The Helm chart of one app version, the same for every environment. Each
environment adds only its hostname, replica count, flag state and secret
references, which Argo CD combines with the chart through an inline values
object. The chart is signed with cosign, pushed to the Kore registry, and
synced by Argo CD by its digest.
_Avoid_: Manifest bundle, release
