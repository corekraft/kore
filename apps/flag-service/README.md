# Flag service

The flag service is the second Kore app. It holds the state of each app flag in
Postgres tables and answers through an API and OFREP. It is a Kotlin BFF with no
frontend.

The service is dark-launched. No environment runs it. No app reads it.

[Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
holds the decision. The paths and table names come from that ADR.

## Calls

All writes need the header `Idempotency-Key`. A stage change needs `base_revision`.
Each call needs the header `Authorization: Bearer <key>`.

| Call                                           | Role                                         |
| ---------------------------------------------- | -------------------------------------------- |
| `PUT /api/v1/apps/{app}/flags/{flag}`          | `platform-agent`                             |
| `GET /api/v1/apps/{app}/flags/{flag}`          | `platform-agent`, `lane-agent`, `operator`   |
| `PUT /api/v1/apps/{app}/flags/{flag}/audience` | `platform-agent`                             |
| `POST /api/v1/apps/{app}/flags/{flag}/advance` | `platform-agent`                             |
| `POST /api/v1/apps/{app}/flags/{flag}/return`  | `lane-agent`, `operator`                     |
| `POST /ofrep/v1/evaluate/flags/{key}`          | `app`, for its own flags                     |

Every refusal has the shape `{code, message, retry, detail}`.

## Tables

Flyway makes three tables: `flags`, `audiences` and `changes`. Run `gradle migrate`
with the `PG*` variables set. `changes` only accepts inserts.

## Test

`mise run test-flag-service`. The tests start a Postgres with Testcontainers, so
they need Docker.
