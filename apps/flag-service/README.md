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

| Call                                           | Role                                       |
| ---------------------------------------------- | ------------------------------------------ |
| `PUT /api/v1/apps/{app}/flags/{flag}`          | `platform-agent`                           |
| `GET /api/v1/apps/{app}/flags/{flag}`          | `platform-agent`, `lane-agent`, `operator` |
| `PUT /api/v1/apps/{app}/flags/{flag}/audience` | `platform-agent`                           |
| `POST /api/v1/apps/{app}/flags/{flag}/advance` | `platform-agent`                           |
| `POST /api/v1/apps/{app}/flags/{flag}/return`  | `platform-agent`, `lane-agent`, `operator` |
| `POST /ofrep/v1/evaluate/flags/{key}`          | `app`, for its own flags                   |

The role table in the ADR is the only role list. The audience call is the sixth call.
The ADR makes `advance` refuse a flag with no audience, and the audience has its own path.

Every refusal has the shape `{code, message, retry, detail}`.

## Tables

Flyway makes three tables: `flags`, `audiences` and `changes`. Run `gradle migrate`
with the `PG*` variables set. `changes` only accepts inserts.

## Test

`mise run test-flag-service`. The tests start a Postgres with Testcontainers, so
they need Docker.

## Skeleton limits

- A flag has stage 0 or stage 1. `advance` refuses stage 2 with `NOT_NEXT_STAGE`.
- Only the kind `staged` exists. `KIND_NOT_BUILT` refuses `boolean`.
- A proof sits inside the `advance` call. The `stage_records` table is a later step.
- The hold mirror is not built. The setting `flag-service.hold-gate` is `closed` by
  default, so `advance` refuses with `HOLD_UNKNOWN`. A return still works. Set
  `none-built` only in a test or on a local machine.
- A flag with `source: file` is a copy that does not serve. OFREP gives no answer for it.
- The service keeps the last good answer of a flag for 15 minutes when the read fails.
  After that, OFREP answers `GENERAL` with status 500, and the app reads the flag off.
- The key of a caller comes from `roles.yaml`, as the SHA-256 of the key. The Keycloak
  grant is a later step. The setting `FLAG_SERVICE_SUBJECT_KEY` holds the key of the
  subject hash and must have 32 characters at least.
