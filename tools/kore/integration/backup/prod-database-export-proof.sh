#!/usr/bin/env bash
set -euo pipefail
umask 077
usage() {
  echo "usage: prod-database-export-proof.sh <identity-file> check|run. Run it from the root of a kore checkout with tools/kore built (npm --prefix tools/kore run build). check tests the identity and the container runtime only. run also reads prod and exports it. Each run needs a recorded approval of the owner first." >&2
  exit 2
}
[ $# -eq 2 ] || usage
IDENTITY=$1
MODE=$2
case "$MODE" in
  check|run) ;;
  *) usage ;;
esac
RECIPIENTS="age1h6uwxh4zzme5z7zan66wzwhhevxn8uqa2mvuavsuswk50z8afpaq8m9ncx age1fj5rf7qrnp2l90fauyh3fqkj5kanezt5ap8d8vkrnwc677pd8gqsk40hcz"
IMG17=ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9
IMG18=ghcr.io/cloudnative-pg/postgresql:18.4@sha256:6138f19539304b585c6cafd1af82ca407f184139459a8e06f0880df4556d3588
NS_UC=${NS_UC:-undercurrent--prod}
NS_KC=${NS_KC:-keycloak}
COPY=kore-restore-proof-$$
OUT=$PWD/.kore/proof-backup/$(date -u +%Y%m%dT%H%M%SZ)

t() { mise exec -- "$@"; }
kore() { t node tools/kore/dist/src/cli/cli.js "$@"; }
K() { t kubectl --context kore-prod "$@"; }

[ -r "$IDENTITY" ] || { echo "STOP: the identity file cannot be read. Next: pass the path of an identity file that you can read, then run again."; exit 1; }
t age --version >/dev/null 2>&1 || { echo "STOP: age cannot run through mise. Next: run mise install in this checkout, then run again."; exit 1; }
opened=0
for r in $RECIPIENTS; do
  if echo probe | t age -r "$r" | t age -d -i "$IDENTITY" >/dev/null 2>&1; then
    echo "identity opens a prod recipient: ${r:0:10}"; opened=1
  fi
done
[ "$opened" = 1 ] || { echo "STOP: the identity opens no prod recipient. Next: pass the identity file of a prod recipient listed in .sops.yaml, then run check again."; exit 1; }
if [ -n "${DOCKER_HOST:-}" ]; then
  host=$DOCKER_HOST
  from=DOCKER_HOST
else
  host=$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null) || { echo "STOP: the active docker context cannot be read. Next: select a local docker context or set DOCKER_HOST to the local unix socket, then run again."; exit 1; }
  from=context
fi
case "$host" in
  unix://?*) ;;
  *)
    scheme=${host%%://*}
    [ "$scheme" != "$host" ] || scheme=unknown
    if [ "$from" = DOCKER_HOST ]; then
      echo "STOP: DOCKER_HOST uses a remote endpoint (scheme $scheme), not a local unix socket. Next: set DOCKER_HOST to the local unix socket, or unset it and select a local docker context, then run again."
    else
      echo "STOP: the active docker context uses a remote endpoint (scheme $scheme), not a local unix socket. Next: select a local docker context, then run again."
    fi
    exit 1 ;;
esac
export DOCKER_HOST=$host
unset DOCKER_CONTEXT
echo "docker endpoint: local unix socket"
docker info >/dev/null || { echo "STOP: no container runtime. Next: start Docker, then run check again."; exit 1; }
names=$(docker ps -a --format '{{.Names}}') || { echo "STOP: docker ps failed. Next: check that docker ps answers on this host, then run again."; exit 1; }
while read -r left; do
  echo "WARNING: another copy is still present: $left. It was not stopped. Next: remove it by hand once its run has ended."
done < <(grep -E '^kore-restore-proof(-[0-9]+)?$' <<< "$names" | grep -vx "$COPY" || true)
docker pull -q "$IMG17" >/dev/null || { echo "STOP: the pinned image $IMG17 cannot be pulled. Next: check the network and the registry, then run again."; exit 1; }
docker pull -q "$IMG18" >/dev/null || { echo "STOP: the pinned image $IMG18 cannot be pulled. Next: check the network and the registry, then run again."; exit 1; }
echo "check passed"
[ "$MODE" = run ] || exit 0

mkdir -p "$OUT"
cleanup() {
  local names
  docker stop "$COPY" >/dev/null 2>&1 && return 0
  names=$(docker ps -a --format '{{.Names}}' 2>/dev/null) || { echo "WARNING: docker ps could not confirm whether $COPY is stopped. If it still runs, it may hold restored prod data. Next: run docker rm -f $COPY, then run again."; return 0; }
  grep -qx "$COPY" <<< "$names" || return 0
  echo "WARNING: the copy container $COPY could not be stopped, and it may still hold restored prod data. Next: run docker rm -f $COPY, then run again."
}
trap cleanup EXIT

cat > "$OUT/counts.sql" <<'SQL'
SELECT format('%I.%I', schemaname, tablename) || ' ' ||
  (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1;
SQL
ROLES_SQL="SELECT format('CREATE ROLE %I;', rolname) FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> 'postgres' ORDER BY 1"

primary() { K -n "$1" get cluster.postgresql.cnpg.io "$2" -o 'jsonpath={.status.currentPrimary}'; }
prod_exec() { local ns=$1 cluster=$2; shift 2; K -n "$ns" exec -i "$(primary "$ns" "$cluster")" -c postgres -- "$@"; }
copy_exec() { docker exec -i "$COPY" "$@"; }
schema_digest() { grep -v -e '^--' -e '^\\restrict ' -e '^\\unrestrict ' -e '^$' | perl -MDigest::SHA=sha256_hex -ne 'chomp; print sha256_hex($_), "\n"'; }
different_lines() { { diff "$1" "$2" || true; } | awk '/^[0-9]/{n+=(l>r?l:r); l=0; r=0} /^</{l++} /^>/{r++} END{n+=(l>r?l:r); print n}'; }
copy_gone() {
  local names
  for _ in 1 2 3 4 5; do
    names=$(docker ps -a --format '{{.Names}}') || { echo "STOP: docker ps failed. Next: check that docker ps answers on this host, then run again."; exit 1; }
    grep -qx "$COPY" <<< "$names" || return 0
    sleep 1
  done
  echo "STOP: the copy container $COPY is still present after the run. Next: remove it with docker rm -f $COPY, then run again."; exit 1
}

verify_export() {
  t node -e '
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const [json, cluster, dir, ns] = process.argv.slice(1);
const fail = (reason, next = `run the export of namespace ${ns} again, then run this proof again.`) => console.log("FAIL " + reason + " Next: " + next);
try {
  const listed = JSON.parse(fs.readFileSync(json, "utf8")).exports.filter((entry) => entry.cluster === cluster);
  if (listed.length === 0) fail(`the export lists 0 files for ${cluster}, so the cluster lacks the label platform.kore.dev/retention=Retain.`, "check the retention column of the cluster list printed at the start; have the owner of the cluster set platform.kore.dev/retention=Retain on it, then run this proof again.");
  else if (listed.length !== 1) fail(`the export lists ${listed.length} files for ${cluster}.`);
  else {
    const { artifact, manifest } = listed[0];
    const made = JSON.parse(fs.readFileSync(path.join(dir, manifest), "utf8"));
    const data = fs.readFileSync(path.join(dir, artifact));
    const sha = crypto.createHash("sha256").update(data).digest("hex");
    if (made.artifact.file !== artifact || made.artifact.sha256 !== sha || made.artifact.bytes !== data.length) fail(`the export file ${artifact} does not match its manifest ${manifest}.`);
    else console.log("OK " + path.join(dir, artifact));
  }
} catch (error) {
  fail(`the export or its manifest cannot be read: ${error.message}.`);
}
' "$1" "$2" "$3" "$4"
}

echo "== what an export would meet (names of clusters and volumes only)"
K get clusters.postgresql.cnpg.io -A -L platform.kore.dev/retention
echo "retained volumes outside a database cluster:"
K get pvc -A -l 'platform.kore.dev/retention=Retain,!cnpg.io/cluster' -o name

prove() {
  local ns=$1 cluster=$2 image=$3 tag=$4 file
  echo "== $cluster"
  local current
  current=$(primary "$ns" "$cluster") || { echo "STOP: kubectl could not read the primary of $cluster in namespace $ns. Next: check the kore-prod context and that the namespace exists, then run again."; exit 1; }
  [ -n "$current" ] || { echo "STOP: the cluster $cluster in namespace $ns has no primary. Next: wait until the cluster reports a current primary, then run again."; exit 1; }
  local encoding
  encoding=$(prod_exec "$ns" "$cluster" psql -d app -At -v ON_ERROR_STOP=1 -c "SHOW server_encoding")
  [ "$encoding" = UTF8 ] || { echo "STOP: the encoding of the prod database is not UTF8. Next: have the database owner convert it to UTF8, then run again. Nothing was exported from $cluster; exports of earlier databases in this run are kept in $PWD/.kore/exports/prod."; exit 1; }
  prod_exec "$ns" "$cluster" psql -d app -At -v ON_ERROR_STOP=1 -f - < "$OUT/counts.sql" > "$OUT/$tag.before"
  local rc=0 exported
  exported=$(kore data export --environment prod --namespace "$ns" --json 2>/dev/null) || rc=$?
  if [ "$rc" != 0 ]; then
    echo "STOP: export of namespace $ns failed with exit status $rc. Its error text is not kept, because it can quote dump data. Next: read the cluster and volume lists printed at the start. Each database cluster needs a primary and the retain policy, and no retained volume may sit outside a cluster. Also check that the kore CLI is built (npm --prefix tools/kore run build), that the kore-prod context answers, and that each recipient in .sops.yaml is a real key, not the placeholder. Fix it, then run again."; exit 1
  fi
  printf '%s\n' "$exported" > "$OUT/$tag.export.json"
  prod_exec "$ns" "$cluster" psql -d app -At -v ON_ERROR_STOP=1 -f - < "$OUT/counts.sql" > "$OUT/$tag.after"
  prod_exec "$ns" "$cluster" pg_dump -d app --schema-only | schema_digest > "$OUT/$tag.schema.prod"
  prod_exec "$ns" "$cluster" psql -d app -At -v ON_ERROR_STOP=1 -c "$ROLES_SQL" > "$OUT/$tag.roles.sql"
  prod_exec "$ns" "$cluster" psql -d app -At -v ON_ERROR_STOP=1 -c "$5" > "$OUT/$tag.version.prod"
  local verified
  verified=$(verify_export "$OUT/$tag.export.json" "$cluster" "$PWD/.kore/exports/prod" "$ns")
  case "$verified" in
    "OK "*) file=${verified#OK } ;;
    *) echo "STOP: ${verified#FAIL }"; exit 1 ;;
  esac
  echo "encrypted export: $(wc -c < "$file" | tr -d ' ') bytes"

  docker run -d --rm --name "$COPY" --log-driver none --network none --tmpfs /restore:rw,mode=1777 "$image" \
    sh -c 'export PATH=/usr/lib/postgresql/'"${tag##*-}"'/bin:$PATH; initdb -D /restore/data -U postgres >/dev/null && exec postgres -D /restore/data -k /restore -c listen_addresses=' >/dev/null
  local ready=0
  for _ in $(seq 1 60); do
    if copy_exec pg_isready -h /restore -U postgres >/dev/null 2>&1; then ready=1; break; fi
    sleep 1
  done
  [ "$ready" = 1 ] || { echo "STOP: the copy server did not start. Next: check that Docker can run the pinned image of this database, then run again."; exit 1; }
  copy_exec psql -h /restore -U postgres -q -v ON_ERROR_STOP=1 -f - < "$OUT/$tag.roles.sql"
  copy_exec createdb -h /restore -U postgres -O app -E UTF8 -T template0 --locale=C app
  local restored=0 restore_err kept
  restore_err=$(t age --decrypt --identity "$IDENTITY" "$file" \
    | copy_exec psql -h /restore -U postgres -d app -q -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never --single-transaction -f - 2>&1 >/dev/null) || restored=$?
  if [ "$restored" = 0 ]; then
    echo "restore: passed"
  else
    docker stop "$COPY" >/dev/null || true
    copy_gone
    kept=$(printf '%s\n' "$restore_err" | grep -oE 'psql:[^:]*:[0-9]+: ERROR: +[0-9A-Z]{5}' || true)
    if [ -z "$kept" ]; then
      echo "STOP: restore failed before psql read any SQL error, so the decryption or the connection to the copy failed. Next: check the age error above, the identity file, and that docker exec reaches the copy container, then run again."; exit 1
    fi
    printf '%s\n' "$kept" > "$OUT/$tag.restore.err"
    echo "STOP: restore failed. Only the SQLSTATE and the line of the error are kept, in $OUT/$tag.restore.err. Next: fix the dump or the schema it restores into, then run again."; exit 1
  fi
  copy_exec psql -h /restore -U postgres -d app -At -v ON_ERROR_STOP=1 -f - < "$OUT/counts.sql" > "$OUT/$tag.copy"
  copy_exec pg_dump -h /restore -U postgres -d app --schema-only | schema_digest > "$OUT/$tag.schema.copy"
  copy_exec psql -h /restore -U postgres -d app -At -v ON_ERROR_STOP=1 -c "$5" > "$OUT/$tag.version.copy"
  docker stop "$COPY" >/dev/null
  copy_gone

  if ! awk 'FILENAME==ARGV[1]||FILENAME==ARGV[2]||FILENAME==ARGV[3]{v=$NF; k=substr($0,1,length($0)-length($NF)-1)
    if (v !~ /^[0-9]+$/ || k == "") {malformed++; next}
    if (FILENAME==ARGV[1]) b[k]=v+0; else if (FILENAME==ARGV[2]) a[k]=v+0; else c[k]=v+0}
    END{n=0; bad=malformed+0; moved=0
      for(k in a){n++; if(!(k in c)){bad++; continue}
        x=((k in b)?b[k]:0); y=a[k]; lo=x<y?x:y; hi=x<y?y:x; if(x!=y)moved++
        if(c[k]<lo||c[k]>hi)bad++}
      for(k in c) if(!(k in a))bad++
      printf "tables %d, changed during the export %d, outside the range %d\n", n, moved, bad
      exit (n==0||bad>0)}' "$OUT/$tag.before" "$OUT/$tag.after" "$OUT/$tag.copy"; then
    echo "STOP: a row count is outside the range read before and after the export, or a count is empty or not a whole number, or no table was read. Next: compare $OUT/$tag.before, $OUT/$tag.after and $OUT/$tag.copy, find the table whose count differs or is not a whole number, fix it, then run again."; exit 1
  fi
  if cmp -s "$OUT/$tag.schema.prod" "$OUT/$tag.schema.copy"; then echo "schema: the same"; else echo "STOP: schema differs in $(different_lines "$OUT/$tag.schema.prod" "$OUT/$tag.schema.copy") lines. Next: find the schema change that differs between prod and the copy, fix the migration, then run again."; exit 1; fi
  local onprod=$(<"$OUT/$tag.version.prod") oncopy=$(<"$OUT/$tag.version.copy")
  [ -n "$onprod" ] && [ "$onprod" = "$oncopy" ] || { echo "STOP: schema version differs. Next: check the newest migration version on prod and on the copy, fix the migration that differs, then run again."; exit 1; }
  echo "schema version: the same ($oncopy)"
}

prove "$NS_UC" undercurrent-db "$IMG18" uc-18 \
  "SELECT version FROM schema_migrations WHERE success ORDER BY installed_rank DESC LIMIT 1"
prove "$NS_KC" keycloak-db "$IMG17" kc-17 \
  "SELECT id FROM databasechangelog ORDER BY orderexecuted DESC LIMIT 1"

echo "exports kept (encrypted, mode 0600): $(ls .kore/exports/prod | wc -l | tr -d ' ') files in $PWD/.kore/exports/prod"
copy_gone
echo "copy removed"
echo "PASSED $(date -u +%Y-%m-%dT%H:%MZ)"
