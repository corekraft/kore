#!/bin/sh
set -eu

mode=${1:-all}
case "$mode" in
  all|bff|frontend) ;;
  *)
    echo "Unknown mode '$mode'. Use all, bff, or frontend." >&2
    exit 2
    ;;
esac

run_node_tests() {
  if [ -d tests ]; then
    node --test tests/*.test.mjs || exit 1
  fi

  if [ -d schema ]; then
    node --test schema/*.test.mjs || exit 1
  fi

  node --test "$(dirname "$0")/check-workflow-pins.test.mjs" || exit 1
  node --test "$(dirname "$0")/check-built-page.test.mjs" || exit 1
}

run_squawk() {
  if [ -d migrations ]; then
    for migration in migrations/*.sql; do
      case "$migration" in
        migrations/V1__create_session_tables.sql)
          npx --yes squawk-cli@2.75.0 --exclude require-timeout-settings,ban-char-field,prefer-bigint-over-int,prefer-text-field "$migration" || exit 1
          ;;
        *)
          npx --yes squawk-cli@2.75.0 --exclude require-timeout-settings "$migration" || exit 1
          ;;
      esac
    done
  fi
}

run_bff() {
  if [ -d bff ]; then
    (cd bff && ./gradlew --no-daemon check) || exit 1
  fi
}

run_frontend() {
  if [ -f frontend/package.json ]; then
    (cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build) || exit 1
    node "$(dirname "$0")/check-built-page.mjs" frontend/dist || exit 1
  fi
}

case "$mode" in
  all)
    run_node_tests
    run_squawk
    run_bff
    run_frontend
    if [ ! -d bff ] && [ ! -d frontend ]; then
      echo "no tests yet"
    fi
    ;;
  bff)
    run_squawk
    run_bff
    ;;
  frontend)
    run_node_tests
    run_squawk
    run_frontend
    ;;
esac
