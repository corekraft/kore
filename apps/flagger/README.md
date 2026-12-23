# Flag service

The flag service is the second Kore app. It holds the state of each app flag in
Postgres tables and answers through an API and OFREP. It is a Kotlin BFF with no
frontend.

The service is dark-launched. No environment runs it. No app reads it.

[Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
holds the decision. The paths and table names come from that ADR.

## Calls

All writes need the header `Idempotency-Key`. A stage change needs `base_revision`.
Each call needs the header `Authorization: Bearer <key>`. Each call that changes state needs a `reason`, which `changes` records.

| Call                                                 | Role                                                 |
| ---------------------------------------------------- | ---------------------------------------------------- |
| `PUT /api/v1/apps/{app}/flags/{flag}`                | `platform-agent`                                     |
| `GET /api/v1/apps/{app}/flags`                       | `platform-agent`, `lane-agent`, `operator`, `reader` |
| `GET /api/v1/apps/{app}/flags/{flag}`                | `platform-agent`, `lane-agent`, `operator`, `reader` |
| `GET /api/v1/apps/{app}/flags/{flag}/history`        | `platform-agent`, `lane-agent`, `operator`, `reader` |
| `POST /api/v1/apps/{app}/flags/{flag}/stage-records` | `platform-agent`                                     |
| `PUT /api/v1/apps/{app}/flags/{flag}/audience`       | `platform-agent`                                     |
| `POST /api/v1/apps/{app}/flags/{flag}/advance`       | `platform-agent`                                     |
| `POST /api/v1/apps/{app}/flags/{flag}/return`        | `platform-agent`, `lane-agent`, `operator`           |
| `POST /api/v1/apps/{app}/flags/{flag}/retry`         | `platform-agent`, `lane-agent`                       |
| `POST /api/v1/apps/{app}/flags/{flag}/restore`       | `lane-agent`, `operator`                             |
| `POST /api/v1/apps/{app}/flags/{flag}/undo`          | `platform-agent`, `lane-agent`, `operator`           |
| `POST /api/v1/holds`                                 | `platform-agent`, `lane-agent`, `operator`           |
| `DELETE /api/v1/holds/{id}`                          | `platform-agent`, `lane-agent`, `operator`, by the release rule below |
| `PUT /api/v1/hold-all`                               | `hold-mirror`                                        |
| `POST /ofrep/v1/evaluate/flags/{key}`                | `app`, for its own flags                             |

The role table in the ADR is the only role list. The audience call is the sixth call.
The import and retry calls refuse with `HOLD_FLAG`, `HOLD_APP`, `HOLD_ALL` and `HOLD_UNKNOWN` under a hold.

The list call answers `{app, flags}`. Each flag has the fields of the read call, sorted by flag name.
The history call answers each change of one flag in order, with `kind`, `at`, `actor`, `role`,
`reason`, `proof` (an object, or `null`), `from_stage` and `to_stage`. It holds no subject.
The ADR makes `advance` refuse a flag with no audience, and the audience has its own path. The audience call takes the boolean field `is_test_user`, which defaults to false; a test user whose `ends_at` lies more than 60 minutes away is refused with `TEST_USER_END_TOO_LONG`.

The body of `POST /api/v1/apps/{app}/flags/{flag}/stage-records` holds `stage`, `digest`, `verdict`, the four counts, `reason`, `source` and `reference`. `source` is `live-run`, `owner-waiver` or `platform-window`. `reference` is a text that names the evidence, for example a run name or an issue. A stored record answers both fields in its view.

The body must hold `evaluation_errors`, a list of objects with `group` (`treated` or `control`) and `kind` (`provider_fatal`, `parse_error` or `flag_not_found`). The caller must send the field, and it sends `[]` when it reports no errors. An absent field, a `null` or a malformed list gives the status 400 and the code `FIELD_INVALID`, and the service stores no record. The service does not store the list, so the check trusts the report of the caller. A record whose verdict is more favourable than the verdict the hard rules allow is refused with `STAGE_RECORD_REFUSED` and reason `VERDICT_DIFFERS`. Its `detail` holds the posted `verdict`, the `ceiling`, the most favourable verdict the record may carry, and `sample_ratio`. The ceiling is `refuted` with a treated evaluation error or a failed sample ratio, `inconclusive` with no treated user, else `confirmed`. From stage 3 with a percentage, the sample ratio is an exact two-sided binomial test of the treated users at alpha 0.001. Each group must expect at least 8 users, and below that `sample_ratio` is `not testable`. Stage 2 and a flag with no percentage give `not applicable`. The service stores none of these results.

Every refusal has the shape `{code, message, retry, detail}`.

## Retry

`POST /api/v1/apps/{app}/flags/{flag}/retry` restarts a refuted stage. The newest stage record of the current stage and digest must have the verdict `refuted`. Otherwise the call refuses with `RETRY_NOT_REFUTED`, and `detail.problem` is `no_record`, `verdict_not_refuted` or `already_retried`. A retry keeps the stage, the audience and the percentage. It raises the revision by 1 and starts the stage clock again. Its row of kind `retry` in `changes` names the refuted record in its proof. No stage record changes.

Two conditions hold for a retry:

- A stage record stored before the retry never counts toward `advance` after the retry. An older confirmed record cannot carry the flag past the refuted one.
- A retry never moves the stage or the audience.

## Roles file

`src/main/resources/roles.yaml` holds one row for each caller key. A row has `actor`,
`role` and `key_sha256`. The role is `platform-agent`, `lane-agent`, `operator`, `reader`, `app` or
`hold-mirror`. A row with the role `app` also names its `app`. A row with the role reader names no app. It reads the three read calls of every app and writes nothing.

`key_sha256` is the SHA-256 of the key in lower-case hex, and never the key. The service
refuses a caller that has no row. A header never grants a role.

## Keycloak tokens

A person or an agent client can call with a Keycloak token in place of a key. The
token is a JWT of the realm, sent as `Authorization: Bearer <token>`. The service
checks its signature, its expiry and its issuer against the key set of the realm.
The `clients` list of `roles.yaml` maps the token's client (`azp`) to a role. A row
with `group` also needs that group in the token's `groups` claim.

The shipped `clients` list maps four clients:

- `flags-platform-agent` gives `platform-agent`.
- `flags-lane-agent` gives `lane-agent`.
- `flags-hold-mirror` gives `hold-mirror`.
- `flags-cli` gives `operator` for a member of the group `platform-operators`.

The service names the caller by its client. It never reads a role from a header, a
claim or a lane name. A token whose client has no row gives `KEY_UNKNOWN`. A
`flags-cli` token without the group gives `ROLE_REFUSED`. A key set that the service
cannot read gives `KEY_SET_UNREACHABLE` with status 503, which says to check the
`jwk-set-uri`. That answer means a service fault, not a bad token.

The check is off until `flag-service.keycloak-tokens.enabled` is `true`. Its
`issuer` and `jwk-set-uri` then need the realm values. With the check off, a token
gives `KEY_UNKNOWN`, as it did before the check existed. The service refuses to
start with the check on and either value empty.

At start-up the service refuses to start on a row with a missing `actor`, `role` or
`key_sha256`, a `key_sha256` that is not 64 lower-case hex characters, or a `key_sha256`
that another row has too. The message names the row by its `actor`, or by its position
when `actor` is missing. The file in the
repository has no row. Its `roles` list names every role, and a test checks that it matches the role
list of the code. On a local machine, set `FLAG_SERVICE_ROLES_FILE` to a file URL
to use another file.

## Database Secrets

The chart reads two Secrets and does not create them. The migrate job takes the
connection fields from `flag-service-db-connection`, with the keys `host`, `port`,
`database`, `username` and `sslmode`. It takes the password from `flag-service-db-app`,
with the key `password`. The ticket
[Fill the resources chart of the flag service with its database claim](https://github.com/corekraft/kore/issues/6071)
creates the database claim that makes them.

## Tables

Flyway makes seven tables: `flags`, `audiences`, `changes`, `stage_records`, `holds`, `hold_ceilings` and `hold_all_periods`.
Run `gradle migrate` with the `PG*` variables set. `changes` and `stage_records` only accept inserts.

A flag hold or an app hold is a row of kind `hold` in `changes`, with the flag `*` for a whole app.
The answer of the hold call names the caller (`placed_by`) and its reason, and its `change_id` is the
hold id. The call takes an optional text field `lane`, the lane name as stated: the service stores it on the hold row and answers it as `lane`. The name grants no right; the role stays the caller's. A release is a row of kind `release` whose `proof` names the hold id. A hold stands while no
release row names it. `advance` refuses with `HOLD_FLAG` under a flag hold and with `HOLD_APP` under an app
hold, and a `return` is never refused. The release rule: a `platform-agent` releases a hold that an agent placed,
a `lane-agent` releases a hold that a `lane-agent` placed, and an `operator` releases any hold.
A release that breaks the rule gives `ROLE_REFUSED`. An unknown or released hold gives `HOLD_NOT_FOUND`.

`holds` has one row, scope `all`: the start time of the comment (`since`), its link (`source_url`),
the check time and whether the hold stands. `hold_ceilings` has one row per flag and start time: the
stage that the flag had then, read from `changes` (0 when it was off). A standing call that arrives
while a hold already stands writes no ceiling row. Each row also holds the digest and the percentage of its flag, both null when the flag has a change newer than the start time.

## Image

`mise run build-flag-service-image` writes `apps/flagger/build/jib-image.tar`. It never pushes the image.

## Run the flagger locally

This section starts the flagger on a local machine, so that a platform agent can call it.
Run each command from the repository root, in one shell. The shell keeps the keys in variables, and
the service runs in the background of that shell. No command prints a key, a password or a token.

The service listens on port 8081 in these commands. Its default port is 8080. Set `SERVER_PORT` to
another port when 8081 is taken.

### Postgres container

Start a Postgres container from the image that
[`TestDatabase.kt`](src/test/kotlin/dev/kore/flagger/support/TestDatabase.kt) pins. The command sets a
user, a password and a database. It generates the password, so no password appears in this file.

The first line removes a container of this name that an earlier run left behind, with its data. The
database is a throwaway, so a rerun begins from an empty one.

```bash
PG_PORT=55432
PG_PASSWORD="$(openssl rand -hex 24)"
docker rm -f flagger-local-pg >/dev/null 2>&1 || true
docker run -d --name flagger-local-pg \
  -e POSTGRES_USER=flagger \
  -e POSTGRES_PASSWORD="$PG_PASSWORD" \
  -e POSTGRES_DB=flagger \
  -p "127.0.0.1:$PG_PORT:5432" \
  ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9
until docker exec flagger-local-pg pg_isready -h 127.0.0.1 -U flagger -d flagger >/dev/null 2>&1; do
  sleep 1
done
```

### Migrate

The migrate task reads the `PG*` variables. It fails with a message that names the variable when one
is missing. Set them first, then run the task.

```bash
export PGHOST=localhost PGPORT="$PG_PORT" PGDATABASE=flagger PGUSER=flagger PGPASSWORD="$PG_PASSWORD" PGSSLMODE=disable
mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -p apps/flagger migrate
```

### Keys and the roles file

Make one key for each row of the roles file. Keep each key in a shell variable. Hash each key with
`sha256sum`. The digest is 64 lower-case hex characters, which `key_sha256` needs.

```bash
KEY_PLATFORM="$(openssl rand -hex 32)"
KEY_APP="$(openssl rand -hex 32)"
KEY_HOLD="$(openssl rand -hex 32)"
DIGEST_PLATFORM="$(printf '%s' "$KEY_PLATFORM" | sha256sum | cut -d' ' -f1)"
DIGEST_APP="$(printf '%s' "$KEY_APP" | sha256sum | cut -d' ' -f1)"
DIGEST_HOLD="$(printf '%s' "$KEY_HOLD" | sha256sum | cut -d' ' -f1)"
```

Write the roles file. It holds only the digests. The directory `apps/flagger/build` is not in git.
Replace `undercurrent` with the name of the app whose flags the proof reads. The row of the role `app`
needs that name, and the service stops at start when the name is missing.

```bash
ROLES_FILE="$PWD/apps/flagger/build/local-roles.yaml"
mkdir -p "$(dirname "$ROLES_FILE")"
printf '%s\n' \
  'rows:' \
  "  - {actor: local-platform, role: platform-agent, key_sha256: \"$DIGEST_PLATFORM\"}" \
  "  - {actor: local-app, role: app, app: undercurrent, key_sha256: \"$DIGEST_APP\"}" \
  "  - {actor: local-hold-mirror, role: hold-mirror, key_sha256: \"$DIGEST_HOLD\"}" \
  > "$ROLES_FILE"
```

The rows are these:

- `local-platform` has the role `platform-agent`. It makes every call of the [Calls](#calls) table that
  names `platform-agent`.
- `local-app` has the role `app` and the field `app`. The OFREP read needs this row.
- `local-hold-mirror` has the role `hold-mirror`. It makes the call `PUT /api/v1/hold-all`.

Each `actor` is fixed. Two rows with the same `key_sha256` stop the start. A change of the roles file
needs a restart of the service. The rules of the file are in [Roles file](#roles-file).

### Start the service

Set the environment of the service. `migrate` reads the `PG*` variables. `bootRun` reads the
`SPRING_DATASOURCE_*` variables. The URL starts with the scheme `jdbc:postgresql`, then `://`, the host, the port and the database.
`FLAG_SERVICE_SUBJECT_KEY` needs 32 characters at least.

```bash
JDBC_SCHEME=jdbc:postgresql
export FLAG_SERVICE_ROLES_FILE="file:$ROLES_FILE"
export FLAG_SERVICE_SUBJECT_KEY="$(openssl rand -hex 32)"
export SPRING_DATASOURCE_URL="$JDBC_SCHEME://localhost:$PG_PORT/flagger"
export SPRING_DATASOURCE_USERNAME=flagger
export SPRING_DATASOURCE_PASSWORD="$PG_PASSWORD"
export SERVER_PORT=8081
mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -p apps/flagger bootRun > apps/flagger/build/local-run.log 2>&1 &
FLAGGER_PID=$!
curl -fsS --retry 90 --retry-connrefused --retry-delay 2 "http://localhost:$SERVER_PORT/actuator/health"
```

The health check answers `UP` when the service runs. Connection refused lines while the service starts
are expected. The log is `apps/flagger/build/local-run.log`.

There is no local switch for the platform flag `flag-service`. The flagger answers once it runs. The only
property gate of the module is `flag-service.keycloak-tokens.enabled`, which is a different switch. It is
`false` by default.

### Write with the hold-mirror key

Every write needs the header `Authorization: Bearer <key>` and the header `Idempotency-Key`. The request
shapes are the helpers `declareRequest`, `nameUser`, `postStageRecord` and `advance` in
[`ApiTest.kt`](src/test/kotlin/dev/kore/flagger/api/ApiTest.kt).

This call writes a hold-all row. Send it again when more than 5 minutes pass, because an older row gives
`HOLD_UNKNOWN`.

```bash
curl -sS -X PUT "http://localhost:$SERVER_PORT/api/v1/hold-all" \
  -H "Authorization: Bearer $KEY_HOLD" \
  -H "Idempotency-Key: hold-$(openssl rand -hex 8)" \
  -H 'Content-Type: application/json' \
  -d "{\"standing\":false,\"since\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"reason\":\"local proof\"}"
```

### Stop

Stop the service and remove the container.

```bash
kill "$FLAGGER_PID"
docker rm -f flagger-local-pg
```

## Test

`mise run test-flagger`. The tests start a Postgres with Testcontainers, so
they need Docker.

## Contract fixtures

Three files in `src/test/resources/contract` hold recorded answers of the service
for the staged flag `cockpit-look-first-title` of the app `undercurrent`. The flag has
three changes: its declaration, a named user and its advance to stage 1.

- `read-staged-flag.json` is the answer of the read call.
- `history-staged-flag.json` is the answer of the history call.
- `list-flags.json` is the answer of the list read.

`ContractFixtureTest.kt` makes these answers through the service and compares them
with the files. Each wall-clock time in an answer is replaced with `2027-01-01T00:00:00Z`
before the comparison. A changed field fails the test, so a change of the service
changes these files in the same pull request.

`corekraft/undercurrent` reads these three files as its contract.

The shared vectors for the three hard rules of a stage record are in `src/test/resources/hard-rule-vectors.json`, and `HardRuleVectorsTest.kt` checks their form.

## Public contract

The three read calls are the public contract of the flag service. The OpenAPI file
[`openapi/read-api.openapi.json`](openapi/read-api.openapi.json) lists them.

The address is the same for nonprod and for prod, because each environment is its own cluster:

`http://flag-service.platform.svc.cluster.local:8080`

The pull request [feat(flag-service): add the flag service record and its BFF render test](https://github.com/corekraft/kore/pull/6185)
sets the organization `platform` in `infra/services/flag-service.yaml`, and the chart names the port 8080.

The flag service answers only while the platform flag flag-service is on.
The address is valid after the service record of the flag service merges.

## Skeleton limits

Each limit has a ticket.

- A flag has stages 0 to 4. Stage 4 is all users. `advance` moves a flag one stage up and
  refuses a skipped stage with `STAGE_NOT_NEXT`. `advance` from stage 3 reaches stage 4 when a
  confirmed stage 3 record exists. Stage 4 has no stage record, so `advance` from stage 4 gives
  `NO_CONFIRMED_RECORD`.
  [#5994](https://github.com/corekraft/kore/issues/5994) tracks the other calls.
- A boolean flag has stages 0 and 1 only. Stage 0 is off, and stage 1 is on for all users.
  `advance` moves it from stage 0 to stage 1, and a `return` with `to_stage` 0 turns it off.
  A boolean flag takes no audience, so `KIND_NOT_BUILT` refuses a user, a group or a percentage on it.
  `declare` accepts `boolean` and creates it at stage 0 and revision 1. The kind `canary` and any
  other kind give `FIELD_INVALID` and store nothing. The slice that opened `declare` to `boolean` is
  [Let the flag service declare a flag of the kind boolean](https://github.com/corekraft/kore/issues/6524).
- The call `PUT /api/v1/hold-all` stores the hold row and writes the ceilings. The loop
  `flag app hold-sync` that sends it is not built, so no row exists until a test or a
  local machine writes one. `advance`, a new audience member and `declare` refuse with
  `HOLD_ALL` while a hold all stands, and with `HOLD_UNKNOWN` when the row is older than
  5 minutes or missing. A return still works. No setting turns this check off.
- A flag with `source: file` is a copy that does not serve. OFREP gives no answer for it.
- The service keeps the last good answer of a flag for 15 minutes when the read fails.
  After that, OFREP answers `GENERAL` with status 500, and the app reads the flag off.
- The key of a caller comes from `roles.yaml`, as the SHA-256 of the key. The Keycloak
  grant is [#5991](https://github.com/corekraft/kore/issues/5991). A bad or duplicate key
  digest stops the start, as the Roles file section says.
- The service record, the chart, the image and the platform flag are
  [#5995](https://github.com/corekraft/kore/issues/5995).
- The `history` call and the list read are built. Their tests are in
  `HistoryTest.kt` and `ListTest.kt`.
- The setting `FLAG_SERVICE_SUBJECT_KEY` holds the key of the subject hash and must have
  32 characters at least. The request hash of an audience call holds the keyed reference
  of the user and never the raw user.

## Codes

The refusal codes of [Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
keep their names: `ROLE_REFUSED`, `REVISION_MISMATCH`, `FLAG_EXPIRED`, `STAGE_NOT_NEXT`,
`HOLD_FLAG`, `HOLD_APP`, `HOLD_ALL`, `HOLD_UNKNOWN`, `NO_CONFIRMED_RECORD`, `SOURCE_REFUSED`,
`STAGE_TOO_LONG`, `AUDIENCE_INCOMPLETE`, `RETURN_NOT_BACK` and `RETRY_NOT_REFUTED`.

The 24-hour minimum of stage time ended, so no code refuses an advance as too short.
`STAGE_TOO_LONG` stays at 7 days.

The skeleton adds these codes. The ADR has no name for them:

- `KEY_MISSING`, `KEY_UNKNOWN`, `IDEMPOTENCY_KEY_REQUIRED`, `IDEMPOTENCY_CONFLICT`,
  `BODY_INVALID`, `FIELD_MISSING`, `FIELD_INVALID` and `REASON_REQUIRED` describe a
  bad call.
- `FLAG_NOT_FOUND` and `FLAG_EXISTS` describe the flag.
- `SOURCE_IS_FILE` refuses a change to a copy that does not serve.
- `AUDIENCE_END_INVALID` refuses an end time that is past or more than 30 days away.
- `KIND_NOT_BUILT` refuses a user, a group or a percentage audience on a boolean flag. `declare`
  takes `boolean`, and `FIELD_INVALID` refuses any kind other than `staged` or `boolean`.
- `HOLD_NOT_FOUND` refuses an unknown or released hold id. The ADR has no name for it.

`NO_CONFIRMED_RECORD` means that no confirmed stage record exists for the current stage and
the digest. The field `detail.problem` tells `no_record` from `verdict_not_confirmed`. A
record counts only when the service stored it after the last change of the stage, so post
a new record after a return.
