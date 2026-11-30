---
status: active
summary: The terms Data services uses in its own sense, from the PostgreSQL platform API and its claim to the connection Secret, the retention label and the tenancy tiers of the proposed data services; shared terms link to the context map.
last-verified: 2026-11-30
---

# Data services glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the app model terms (service, suborg, suborg namespace, grant) and
the flag terms (feature flag, environment flag). **Route** is
[Name serving's](../name-serving/GLOSSARY.md) and **Retained data** is
[Data protection and recovery's](../data-protection/GLOSSARY.md); this domain
uses both with the same meaning and does not restate them. The migration
credential and the runtime credential are
[Database change safety's](../database-change/GLOSSARY.md): this domain renders
those two roles and does not define them. A word with another meaning elsewhere
is listed under [Terms with two meanings](../context-map.md#terms-with-two-meanings):
here _tier_ means a data service's tenancy level. _Dedicated_ is not listed there
yet; the charter's [open question on the homonym list](CHARTER.md#open-questions)
(#2573) decides whether it is, and until then _dedicated store_ names a store one
tenant root gets for itself.

**PostgreSQL platform API**:
The namespaced `PostgreSQLInstance` API an app claims a database through. Crossplane
serves it, and the environment's composition fulfils each claim. It takes portable
inputs only.
_Avoid_: Postgres API, database API, PostgreSQL CRD

**Database claim**:
An app's namespaced request for one PostgreSQL database, written in the application's
release. It names a connection Secret and a retention policy, and it names no provider.
_Avoid_: Database request, database resource, database object

**Composition**:
The Crossplane composition that turns a claim into a composed database, its connection
Secret, its certificate and its status. Each environment has one, and each publishes
the same Secret schema and readiness contract.
_Avoid_: Template, manifest

**Composed database**:
The CloudNativePG cluster a composition creates for one claim. Crossplane owns it, and
Helm does not.
_Avoid_: Database pod, database server

**Connection Secret**:
The fixed Secret a claim names, from which an app reads how to connect: the host, the
port, the database, the user, and the name of the password Secret. It never carries the
password itself ([ADR 0024](../../decisions/0024-reference-app-database-access.md#decision)).
_Avoid_: Credentials file, DB secret, connection string

**Password Secret**:
The Secret, named by the connection Secret's password reference, that holds the database's
generated password. A workload reads it through a `secretKeyRef`, never as a value.
_Avoid_: Password value, password file, DB password

**Retention policy**:
The claim's input that says whether its data outlives the claim. It is one of the two
values the API accepts, `Retain` or `Delete`. What is kept, and what the platform
reports as kept, is [Data protection and recovery's **Retained data**](../data-protection/GLOSSARY.md).
_Avoid_: Retention setting, keep flag

**Retention label**:
The `platform.kore.dev/retention` label the composition puts on the composed database's
volumes, matching the claim's retention policy. Retained-data discovery reads it
([ADR 0020](../../decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
_Avoid_: Retention tag, retention annotation

**Database health condition**:
The `DatabaseHealthy` condition the composition sets on a claim from the composed
database's phase and endpoint. A failure appears there instead of an auto-ready claim
waiting on it
([ADR 0020](../../decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
_Avoid_: Health flag, ready flag

**Reference app**:
The sample app in `apps/reference`, which shows the platform's database access: the
client, the password reference and the readiness check
([ADR 0024](../../decisions/0024-reference-app-database-access.md#decision)).
_Avoid_: Demo app, example app

**Data service**:
A store an app claims through a platform API. PostgreSQL is the only one offered today;
the document, key-value, Kafka and object stores are proposed
([ADR 0048](../../decisions/0048-data-service-tenancy-tiers.md),
[ADR 0049](../../decisions/0049-data-store-implementations.md)).
_Avoid_: Backing service, managed service

**Tenancy tier** _(proposed)_:
How many tenants share a data service: one instance per claim, a store shared per
environment and partitioned by organization and service, or a **Dedicated store** for
one tenant root ([ADR 0048](../../decisions/0048-data-service-tenancy-tiers.md)).
_Avoid_: Level, size, dedicated tier

**Dedicated store** _(proposed)_:
A Kafka cluster or object store that one tenant root gets for itself, when its
administrators request it in the Organization resource and an operator approves
([ADR 0048](../../decisions/0048-data-service-tenancy-tiers.md)). A suborg's **Dedicated
tier** is a different thing, a vCluster ([Suborgs](../suborgs/GLOSSARY.md)).
_Avoid_: Dedicated tier, private cluster

**Database route** _(proposed)_:
The **Route** of one PostgreSQL 17 or 18 database: a `TLSRoute` in the database's own
namespace, attached to the Gateway's `postgres` listener, backed by the database's
read-write Service ([ADR 0139](../../decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md)).
It is [Name serving's Route](../name-serving/GLOSSARY.md) for a database, with the same
meaning, and the listener it attaches to is Name serving's.
_Avoid_: Database gateway, database ingress, DB route
