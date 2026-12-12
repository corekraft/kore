---
status: proposed
summary: While a flag is off, the git records work as before; an import command loads one suborg into the Kore API, whose services then move to their own namespaces and to OCI charts, one suborg at a time.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0278: The git records continue behind a flag, and one suborg at a time moves to the Kore API

Source: decision 11 of [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190)

Refines: [An app is a service with a two-file record in Kore and its source in its own repository](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md)

## Context

The [spec](https://github.com/corekraft/kore/issues/5190) moves tenant state from the Kore repository into the Kore API. A service exists today only as a two-file record in the Kore repository. [An app is a service with a two-file record in Kore and its source in its own repository](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md) defines that record. The move must not stop the records that run today. It must also reach the services one suborg at a time.

## Decision

- While the flag is off, the records in git work as before.
- An import command loads one suborg into the Kore API.
- The services of an imported suborg then move to their own namespaces, and their source changes to the OCI charts.
- The services move one suborg at a time. This ADR does not choose the first suborg. A separate choice decides it.

## Consequences

- A suborg that is not imported yet keeps its records in git.
- Those records keep the form of [An app is a service with a two-file record in Kore and its source in its own repository](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md).
- The services of an imported suborg take their namespaces and their OCI charts from the Kore API. The [spec](https://github.com/corekraft/kore/issues/5190) sets out the namespace for each service.
- This ADR does not decide when the flag retires.
