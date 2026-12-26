export const MISE_STUB = `#!/usr/bin/env bash
shift 2
exec "$@"
`;

export const KUBECTL_STUB = `#!/usr/bin/env bash
shift 2
if [ "$1" = get ]; then exit 0; fi
ns=$2; shift 2
if [ "$1" = get ]; then [ -n "\${NO_PRIMARY:-}" ] || echo "kore-proof-$3"; exit 0; fi
if [ "$1" = exec ]; then pod=$3; shift 6; exec docker exec -i "$pod" "$@"; fi
exit 98
`;

export const KORE_STUB = `#!/usr/bin/env bash
if [ "$1" = -e ]; then exec "$KORE_REAL_NODE" "$@"; fi
ns=""
while [ $# -gt 0 ]; do
  if [ "$1" = --namespace ]; then ns=$2; fi
  shift
done
if [ -n "\${FORCE_EXPORT_ERROR:-}" ]; then
  echo "export wrote row row-marker-7f3a"
  echo "export failed while reading row row-marker-7f3a" >&2
  exit 1
fi
c=undercurrent-db
if [ "$ns" = keycloak ]; then c=keycloak-db; fi
mkdir -p .kore/exports/prod
file=$c-$(date +%s%N).sql.age
docker exec "kore-proof-$c" pg_dump --dbname=app --format=plain \\
  | { if [ -n "\${DROP_INDEX:-}" ]; then grep -v '^CREATE INDEX'; else cat; fi; } \\
  | { cat; if [ -n "\${FORCE_RESTORE_ERROR:-}" ]; then echo "INSERT INTO public.note VALUES ('row-marker-7f3a', 'x');"; fi; if [ -n "\${FORCE_EXTRA_ROW:-}" ]; then echo "INSERT INTO public.note VALUES (2, 'extra');"; fi; if [ -n "\${DELETE_IN_COPY:-}" ]; then echo "DELETE FROM $DELETE_IN_COPY;"; fi; if [ -n "\${FORCE_VERSION_DIFF:-}" ]; then echo "UPDATE public.schema_migrations SET version = '8';"; fi; if [ -n "\${SLOW_RESTORE:-}" ]; then echo "DO \\$\\$ BEGIN RAISE NOTICE 'row-marker-7f3a'; END \\$\\$;"; echo "SELECT pg_sleep(60);"; fi; } \\
  | age -r "$PROOF_RECIPIENT" > ".kore/exports/prod/$file"
sha=$(sha256sum ".kore/exports/prod/$file" | cut -d' ' -f1)
bytes=$(wc -c < ".kore/exports/prod/$file" | tr -d ' ')
if [ -n "\${FORCE_MANIFEST_MISMATCH:-}" ]; then sha=0000000000000000000000000000000000000000000000000000000000000000; fi
if [ -n "\${DECOY_NEWER:-}" ]; then printf 'decoy' > ".kore/exports/prod/$c-decoy.sql.age"; touch -d '+1 day' ".kore/exports/prod/$c-decoy.sql.age"; fi
printf '{"version":1,"environment":"prod","createdAt":"proof","recipient":"proof","contents":{"kind":"cnpg-database","namespace":"%s","cluster":"%s","database":"app","format":"pg_dump-plain"},"artifact":{"file":"%s","sha256":"%s","bytes":%s}}\\n' "$ns" "$c" "$file" "$sha" "$bytes" > ".kore/exports/prod/$file.manifest.json"
if [ -n "\${NO_EXPORT_LIST:-}" ]; then printf '{"exports":[]}\\n'; else printf '{"exports":[{"artifact":"%s","manifest":"%s.manifest.json","sha256":"%s","cluster":"%s"}]}\\n' "$file" "$file" "$sha" "$c"; fi
`;

export function dockerStub(realDocker: string): string {
  return `#!/usr/bin/env bash
runs=$(grep -c '^run ' "$DOCKER_LOG" 2>/dev/null || true)
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = ps ] && [ -n "\${DOCKER_FAIL_PS:-}" ]; then
  echo "Cannot connect to the Docker daemon" >&2
  exit 1
fi
if [ "$1" = pull ] && [ -n "\${DOCKER_FAIL_PULL:-}" ]; then
  echo "pull denied" >&2
  exit 1
fi
if [ "$1" = stop ]; then date +%s > "$DOCKER_LOG.stopped"; fi
if [ "$1" = ps ] && [ -n "\${DOCKER_STUCK_COPY:-}" ] && [ -f "$DOCKER_LOG.stopped" ]; then
  grep -o -m1 'kore-restore-proof-[0-9]*' "$DOCKER_LOG"
  exit 0
fi
if [ "$1" = ps ] && [ -n "\${DOCKER_SLOW_REMOVE:-}" ] && [ -f "$DOCKER_LOG.stopped" ] && [ $(( $(date +%s) - $(cat "$DOCKER_LOG.stopped") )) -lt "\${DOCKER_SLOW_REMOVE}" ]; then
  grep -o -m1 'kore-restore-proof-[0-9]*' "$DOCKER_LOG"
  exit 0
fi
if [ "$1" = stop ] && [ -n "\${DOCKER_KEEP_COPY:-}" ] && [ "\${runs:-0}" -ge 2 ]; then exit 0; fi
if [ "$1" = stop ] && [ -n "\${DOCKER_COPY_DIED:-}" ]; then ${realDocker} rm -f "$2" >/dev/null 2>&1; echo "Error response from daemon: stop refused" >&2; exit 1; fi
if [ "$1" = stop ] && [ -n "\${DOCKER_FAIL_STOP:-}" ]; then echo "Error response from daemon: stop refused" >&2; exit 1; fi
if [ "$1" = exec ] && [ -n "\${DOCKER_FAIL_RESTORE_CONN:-}" ] && [[ "$*" == *--single-transaction* ]]; then echo "could not connect to the copy server" >&2; exit 2; fi
if [ "$1" = exec ] && [ -n "\${DOCKER_RESTORE_STDERR:-}" ] && [[ "$*" == *--single-transaction* ]]; then cat >/dev/null; printf '%s\\n' "psql:-:1: ERROR:  22P02" "\${DOCKER_RESTORE_STDERR}" >&2; exit 1; fi
exec ${realDocker} "$@"
`;
}

export const ROLES_SQL = `CREATE ROLE app LOGIN;
CREATE DATABASE app OWNER app ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C';
`;

export const TABLES_SQL = `SET ROLE app;
CREATE TABLE schema_migrations(installed_rank int, version text, success boolean);
INSERT INTO schema_migrations VALUES (1,'7',true);
CREATE TABLE databasechangelog(id text, orderexecuted int);
INSERT INTO databasechangelog VALUES ('26.0-change',1);
CREATE TABLE note(id int PRIMARY KEY, body text DEFAULT 'Grüße');
COMMENT ON TABLE note IS 'Überblick — 日本語';
INSERT INTO note VALUES (1,'Grüße ñ 日本語 — ✓');
CREATE INDEX note_body_idx ON note(body);
`;

export const SQL_ASCII_PROD_SQL = `DROP DATABASE app;
CREATE DATABASE app OWNER app ENCODING 'SQL_ASCII' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C';
`;
