---
status: active
summary: The terms Data services uses in its own sense, from the PostgreSQL platform API and its claim to the connection Secret, the retention label and the tenancy tiers of the proposed data services; shared terms link to the context map.
last-verified: 2026-11-30
---

# Data services glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the app model terms (service, suborg, suborg namespace, grant) and
the flag terms (feature flag, environment flag). **Database claim**, **Composition**,
**Reference app** and **Retention label** are used the same way by other domains, so
[Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md#from-data-services) defines them once. **Route** is
[Name serving's](../name-serving/GLOSSARY.md) and **Retained data** is
[Data protection and recovery's](../data-protection/GLOSSARY.md); this domain
uses both with the same meaning and does not restate them. The migration
credential and the runtime credential are
[Database change safety's](../database-change/GLOSSARY.md): this domain renders
those two roles and does not define them. A word with another meaning elsewhere
is listed under [Terms with two meanings](../terms-with-two-meanings.md):
here _tier_ means a data service's tenancy level. _Dedicated_ is not listed there
yet; the charter's [open question on the homonym list](CHARTER.md#open-questions)
(#2573) decides whether it is, and until then _dedicated store_ names a store one
tenant root gets for itself.

**PostgreSQL platform API**:
The namespaced `PostgreSQLInstance` API an app claims a database through. Crossplane
serves it, and the environment's composition fulfils each claim. It takes portable
inputs only.
_Avoid_: Postgres API, database API, PostgreSQL CRD

**Composed database**:
The CloudNativePG cluster a composition creates for one claim. Crossplane owns it, and
Helm does not.
_Avoid_: Database pod, database server

**Connection Secret**:
The fixed Secret a claim names, from which an app reads how to connect: the host, the
port, the database, the user, and the name of the password Secret. It never carries the
password itself ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)).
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

**Database health condition**:
The `DatabaseHealthy` condition the composition sets on a claim from the composed
database's phase and endpoint. A failure appears there instead of an auto-ready claim
waiting on it
([Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
_Avoid_: Health flag, ready flag

**Data service**:
A store an app claims through a platform API. PostgreSQL is the only one offered today;
the document, key-value, Kafka and object stores are proposed
([Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md),
[Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](decisions/0049-data-store-implementations.md)).
_Avoid_: Backing service, managed service

**Tenancy tier** _(proposed)_:
How many tenants share a data service: one instance per claim, a store shared per
environment and partitioned by organization and service, or a **Dedicated store** for
one tenant root ([Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md)).
_Avoid_: Level, size, dedicated tier

**Dedicated store** _(proposed)_:
A Kafka cluster or object store that one tenant root gets for itself, when its
administrators request it in the Organization resource and an operator approves
([Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md)). A suborg's **Dedicated
tier** is a different thing, a vCluster ([Suborgs](../suborgs/GLOSSARY.md)).
_Avoid_: Dedicated tier, private cluster

**Database route** _(proposed)_:
The **Route** of one PostgreSQL 17 or 18 database: a `TLSRoute` in the database's own
namespace, attached to the Gateway's `postgres` listener, backed by the database's
read-write Service ([Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md)).
It is [Name serving's Route](../name-serving/GLOSSARY.md) for a database, with the same
meaning, and the listener it attaches to is Name serving's.
_Avoid_: Database gateway, database ingress, DB route
