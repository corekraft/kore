export const MISE_STUB = `#!/usr/bin/env bash
shift 2
exec "$@"
`;

export const KUBECTL_STUB = `#!/usr/bin/env bash
shift 2
if [ "$1" = get ]; then exit 0; fi
ns=$2; shift 2
if [ "$1" = get ]; then echo "kore-proof-$3"; exit 0; fi
if [ "$1" = exec ]; then pod=$3; shift 6; exec docker exec -i "$pod" "$@"; fi
exit 98
`;

export const KORE_STUB = `#!/usr/bin/env bash
ns=""
while [ $# -gt 0 ]; do
  if [ "$1" = --namespace ]; then ns=$2; fi
  shift
done
if [ -n "\${FORCE_EXPORT_ERROR:-}" ]; then
  echo "export failed while reading row row-marker-7f3a" >&2
  exit 1
fi
c=undercurrent-db
if [ "$ns" = keycloak ]; then c=keycloak-db; fi
mkdir -p .kore/exports/prod
docker exec "kore-proof-$c" pg_dump --dbname=app --format=plain \\
  | { if [ -n "\${DROP_INDEX:-}" ]; then grep -v '^CREATE INDEX'; else cat; fi; } \\
  | { cat; if [ -n "\${FORCE_RESTORE_ERROR:-}" ]; then echo "INSERT INTO public.note VALUES ('row-marker-7f3a', 'x');"; fi; if [ -n "\${FORCE_EXTRA_ROW:-}" ]; then echo "INSERT INTO public.note VALUES (2, 'extra');"; fi; } \\
  | age -r "$PROOF_RECIPIENT" > ".kore/exports/prod/$c-$(date +%s%N).sql.age"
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
if [ "$1" = stop ] && [ -n "\${DOCKER_KEEP_COPY:-}" ] && [ "\${runs:-0}" -ge 2 ]; then exit 0; fi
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
