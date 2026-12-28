# Kotlin BFF template

Golden-path template for a Kotlin Spring Boot backend for frontend
([Run the BFF on the JVM with the Java agent and a build-time AOT cache](../../docs/domains/golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).

- Jib builds the image on the pinned GraalVM JDK, run as a JVM. The base is the
  Oracle Linux 9 variant of JDK 25.0.5.1, which is chosen for x86-64-v2 hosts;
  its start on such a host is not yet proven
  ([Run the Kotlin BFF, flagger, Grants and lanes images on the current OL9 GraalVM base, JDK 25.0.5.1](../../docs/domains/golden-path/decisions/0453-run-the-kotlin-bff-flagger-grants-and-lanes-images-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md),
  which refines [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](../../docs/domains/golden-path/decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md)).
- The OpenTelemetry Java agent is downloaded by version and checked against its
  pinned SHA-256 before it is used.
- `aotTraining` runs the app once in the same base image with the agent, stops
  after the Spring context refreshes, and writes the JDK AOT cache that Jib adds
  as a layer.

Build: `gradle jib --image=<ref>` (needs Docker for the training run). Nothing
deploys this template yet; the live build and startup measurement are owed.

## Sign-in

Sign-in is behind the `golden-path-signin` flag, off in every environment
overlay. The Service's chart passes the flag to the application as
`GOLDEN_PATH_SIGNIN`, and only the exact value `true` turns the flow on. A
value that is neither `true` nor `false` refuses to start.

With the flag off, every route answers as it did before sign-in existed, and no
session is created.

The flow adds one authenticated probe, `GET /api/whoami`, under `/api` so the
delivered route reaches it. With sign-in on, a signed-in session gets 200 and
`{"signedIn":true}`, with no token, claim, name or session id in it. Without a
session the request is redirected to `/oauth2/authorization/golden-path`, never
answered 200. With the flag off it answers 404.

With the flag on, set these three environment variables at run time. They are
never committed, and the client secret is never logged or printed:

- `OIDC_ISSUER_URI`: the OIDC provider's issuer. Discovery is read from it when
  the application starts.
- `OIDC_CLIENT_ID`: the client id the provider issued.
- `OIDC_CLIENT_SECRET`: the client secret the provider issued.

A missing or blank variable refuses to start, and the message names it. The
session cookie is host-only, HttpOnly, Secure and SameSite lax. Every path
except the health probes (`/actuator/health`) and the sign-in routes needs a
signed-in session; an unauthenticated request is redirected to sign-in and
never served.

## Flags

`GET /api/flags` answers the application's own flags, read from the flags file
the platform mounts at `/etc/kore/flags` (the `kore.flags.directory` setting).
The answer is a JSON object with one boolean per flag the file sets to a boolean.
A flag the file does not name, or sets to anything but a JSON boolean, is left
out, so a reader treats it as off. A missing or unreadable file answers `{}`.
The file is re-read at most every 30 seconds. With sign-in on, the route needs a
signed-in session like every other `/api` path.

## Session store

With sign-in on and `GOLDEN_PATH_BFF_SHARED_SESSION=true`, the session and the
OAuth2 authorization request live in a PostgreSQL database through Spring Session
JDBC
([The golden-path BFF keeps its session in the platform PostgreSQL database](../../docs/domains/golden-path/decisions/0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)),
so a callback that lands on another replica finds them, and the signed-in BFF can
run more than one replica once the chart turns `golden-path-bff-shared-session` on.
The chart sets that variable only while the flag is on. Without it, sessions stay
in memory and the signed-in BFF runs one replica.
The Service's chart claims the database through the
platform PostgreSQL API and passes its connection by reference as
`SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` and
`SPRING_DATASOURCE_PASSWORD`; set these at run time. They are never committed, the
password is never logged or printed, and with the store on a missing one refuses to
start and names it and the flag. `application.yaml` holds no connection value.

- With sign-in off there is no datasource, no JDBC session and no session cookie,
  so the AOT training and verify runs need no database.
- With sign-in on and the flag off, the context starts with no datasource and the
  sessions in memory.
- The `migrate` command creates the two session tables (see Migrations below).
  The app creates nothing once `schema_migrations` exists. If a session table is
  missing then, the app refuses to start and names the migrate command. Only a
  database that `migrate` has never run against gets the tables created at start,
  by an idempotent script under a PostgreSQL advisory lock, so replicas that start
  together do not race.
- A session lasts 30 minutes from its last request, and each replica deletes
  expired rows every five minutes.
- The database is not part of `/actuator/health`: a database blip does not
  restart or unready the replicas.
- The session cookie is named `SESSION`; its attributes are unchanged.

The one-replica rule of issue 1837 stays in the chart until
`golden-path-bff-shared-session` is on. The signed-in scale-out and
high-availability claims wait for the live runs on issue 1841.

Pinned sign-in dependencies and their evidence are in
[`infra/catalog/compatibility.md`](../../infra/catalog/compatibility.md).

## Migrations

Flyway runs only in the `migrate` command, `dev.kore.bff.migration.MigrateKt`,
never at app start. The migration files live in
`src/main/resources/db/migration`, on the classpath as `db/migration`, and are
recorded in the `schema_migrations` table. The command reads `PGHOST`, `PGPORT`, `PGDATABASE`,
`PGUSER`, `PGPASSWORD` and `PGSSLMODE`, the variables the platform Job sets. A
missing or blank variable stops it and names that variable. The password is
never printed.

To migrate a local PostgreSQL, set the five variables and `PGSSLMODE`, then run
`gradle migrate` in `templates/kotlin-bff`. Each migration file holds no `SET`
line: the command sets the lock and statement timeouts on each connection.

The `migrate` command creates the two session tables, `SPRING_SESSION` and
`SPRING_SESSION_ATTRIBUTES`, and their two indexes, `SPRING_SESSION_IX2` and
`SPRING_SESSION_IX3`. The app creates them at start only on a database that
`migrate` has never run against, as described under Session store. `migrate`
refuses two states of a database, and each refusal names the steps to run on it:

- **A database the app started against before `migrate` ran.** It holds the
  session tables but no `schema_migrations` history. To recover, stop the app,
  drop the two session tables, and run the migrate command again (locally:
  `gradle migrate` in the app's BFF folder) before the app starts again. The
  tables hold only sessions, so every signed-in user signs in again. Drop the
  attributes table with the session table in one statement:
  `DROP TABLE SPRING_SESSION_ATTRIBUTES, SPRING_SESSION;`.
- **A session migration that did not finish, or a session index left INVALID.**
  A failed session migration is recorded in `schema_migrations`. An index that a
  build is still creating is listed in `pg_stat_progress_create_index`, and
  `migrate` does not refuse it. To recover from a failed build, run these steps
  on that database, in order, and then run the migrate command again (locally:
  `gradle migrate` in the app's BFF folder):
  1. `DROP INDEX CONCURRENTLY IF EXISTS SPRING_SESSION_IX2;`
  2. `DROP INDEX CONCURRENTLY IF EXISTS SPRING_SESSION_IX3;`
  3. `DELETE FROM schema_migrations WHERE success = false;`

  Dropping a session index that is valid is harmless, because the migration
  builds it again.

A failed migration of any other version is not refused with these steps. Flyway
reports it unchanged.

## App flags

The workload chart mounts the service's flag state as the directory
`/etc/kore/flags`, holding `flags.json`, a JSON object of flag name to boolean
([App flags](../../docs/domains/app-flags/CHARTER.md)). The BFF reads it through
`FlagReader`, a Spring bean whose directory is `kore.flags.directory`. It re-reads
the file at most every 30 seconds, so a change reaches a flag in up to that
long. A missing file, a malformed file, a file that is not a JSON object, a flag
it does not name and a value that is not `true` all read as off. The reader
never writes the file.

## OpenAPI contract

`openapi/bff.openapi.json` is the OpenAPI 3.1 contract of the routes the app
serves under `/api`. It sits outside `src/main`, so the build never puts it in
the jar or the image. It describes `GET /api/flags` only. The sign-in probe
`GET /api/whoami` exists only while sign-in is on, so it is not part of the
contract.

`BffContractTest` checks the contract against the running app, with sign-in
off and no database:

- The file names exactly the `/api` routes the app's own classes serve, by path
  and method, in both directions.
- Each operation answers a status and a content type its responses name.
- Each body matches the schema of its response. The check reads the JSON Schema
  keywords `type`, `properties`, `required`, `additionalProperties` and `items`.

Run it with `mise run test-kotlin-bff-contract`. It needs no Docker.
