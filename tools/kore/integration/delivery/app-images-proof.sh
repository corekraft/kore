#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
FIXTURES="$ROOT/tools/kore/integration/delivery/fixtures"
REPO="corekraft/example-app-images"
REMOTE="${KORE_PROOF_REMOTE:-https://github.com/$REPO.git}"
STATE="${KORE_PROOF_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/kore/app-images-proof.state}"
WORK="$(dirname "$STATE")/app-images-proof-work"
ISSUER="https://token.actions.githubusercontent.com"
if [[ -n "${KORE_PROOF_KORE:-}" ]]; then
  KORE_CMD=("$KORE_PROOF_KORE")
else
  KORE_CMD=(node "$ROOT/tools/kore/dist/src/cli/cli.js")
fi
RUN_ID=""
RUN_CONCLUSION=""
RUN_URL=""
RERUN_GUIDE="run all jobs of that workflow run again on GitHub, only for a transient failure, such as a network or runner error. Any other fix needs a new kore commit: move $STATE aside, then run with that commit's 40-character SHA"
BUILD_ONLY_GUIDE="read the log of that run; a transient failure, such as a network or runner error, is rerun on GitHub. Any other fix needs a new kore commit on main, then rerun build-only with that commit's 40-character SHA"

fail() {
  printf 'app-images-proof: %s\n' "$*" >&2
  exit 1
}

gitc() {
  local dir="$1"
  shift
  git -C "$dir" -c user.name=kore-proof -c user.email=proof@kore.internal -c commit.gpgsign=false "$@"
}

has_trailer() {
  local message
  message="$(gitc "$1" log -1 --format=%B "$2")"
  grep -Eq '^Safety-pattern: ' <<< "$message"
}

rehearse() {
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then
    fail "rehearse runs only on the local host, not in GitHub Actions; run it on the workstation"
  fi
  local dir app base pass_head bad_head
  dir="${KORE_PROOF_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/app-images-rehearse.XXXXXX")}"
  app="$dir/app"
  mkdir -p "$app"
  cp -R "$FIXTURES/app-images/." "$app/"
  gitc "$app" init -q -b main
  gitc "$app" add -A
  gitc "$app" commit -q -m "chore: start the app"
  base="$(gitc "$app" rev-parse HEAD)"
  cp "$FIXTURES/app/flags.json" "$app/flags.yaml"
  gitc "$app" add -A
  gitc "$app" commit -q -m "feat: add the new checkout" -m "Safety-pattern: feature-flagged"
  pass_head="$(gitc "$app" rev-parse HEAD)"
  gitc "$app" checkout -q --detach "$base"
  cp "$FIXTURES/app/flags.json" "$app/flags.yaml"
  gitc "$app" add -A
  gitc "$app" commit -q -m "feat: add the new checkout"
  bad_head="$(gitc "$app" rev-parse HEAD)"
  evaluate "$app" "$base" "$pass_head" pass
  evaluate "$app" "$base" "$bad_head" fail
  printf 'rehearse: ok, one pass and one failure on the Safety-pattern trailer; the rehearsal repository is kept at %s\n' "$app"
}

evaluate() {
  local app="$1" base="$2" head="$3" want="$4" plan version digest report code=0 reason trailer
  gitc "$app" checkout -q --detach "$head"
  plan="$("${KORE_CMD[@]}" app-images "$app")"
  version="$(node -p "JSON.parse(process.argv[1]).version" "$plan")"
  digest="sha256:$(printf 'e%.0s' $(seq 1 64))"
  report="$app.$want.eval.json"
  "${KORE_CMD[@]}" eval "$app" --base "$base" --version "$version+${head:0:12}" \
    --digest "$digest" --today "$(date -u +%F)" > "$report" || code=$?
  reason="$(node -p "(JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).failures || []).join('; ')" "$report")"
  if has_trailer "$app" "$head"; then
    trailer=present
  else
    trailer=missing
  fi
  if [[ "$want" == pass && "$trailer" == present && "$code" -eq 0 ]]; then
    printf 'pass: head %s has a Safety-pattern trailer, and kore eval passed\n' "${head:0:12}"
  elif [[ "$want" == fail && "$trailer" == missing && "$code" -ne 0 ]] && grep -q 'no Safety-pattern trailer' <<< "$reason"; then
    printf 'fail: head %s lacks a Safety-pattern trailer; kore eval refused it: %s\n' "${head:0:12}" "$reason"
  else
    fail "rehearse: head ${head:0:12} did not behave as expected: trailer $trailer, kore eval exit $code, failures: $reason. Fix: read the kore eval report at $report, then fix kore or the fixture and rerun rehearse"
  fi
}

state_get() {
  sed -n "s/^$1=//p" "$STATE" | tail -n 1
}

state_set() {
  printf '%s=%s\n' "$1" "$2" >> "$STATE"
}

ensure_repo() {
  if [[ -n "$(state_get repo)" ]]; then
    return
  fi
  if ! gh repo view "$REPO" --json name > /dev/null 2>&1; then
    gh repo create "$REPO" --private || fail "gh could not create $REPO; log gh in with an account that can create repos, then rerun run with the same SHA"
  fi
  state_set repo created
}

ensure_work() {
  if [[ ! -d "$WORK/.git" ]]; then
    mkdir -p "$WORK"
    gitc "$WORK" init -q -b main
  fi
  local heads has_head=""
  heads="$(gitc "$WORK" ls-remote --heads "$REMOTE" main)" \
    || fail "git could not read branch main of $REPO, so nothing was pushed; a failed read is not an empty repository. Fix: check the network and the gh login, then rerun run with the same SHA"
  if gitc "$WORK" rev-parse -q --verify HEAD > /dev/null; then
    has_head=yes
  fi
  if [[ -z "$heads" ]]; then
    return
  fi
  gitc "$WORK" fetch -q "$REMOTE" main \
    || fail "git could not fetch branch main of $REPO, so nothing was pushed. Fix: check the network and the gh login, then rerun run with the same SHA"
  if [[ -z "$has_head" ]]; then
    gitc "$WORK" reset -q --hard FETCH_HEAD
    return
  fi
  gitc "$WORK" reset -q --hard
  gitc "$WORK" rebase -q FETCH_HEAD || {
    gitc "$WORK" rebase --abort
    fail "a commit on branch main of $REPO changed a file the proof also changes, so the work folder could not be rebased onto it and nothing was pushed. Fix: read those commits on main, resolve them there, then rerun run with the same SHA"
  }
}

copy_fixture() {
  rm -rf "$WORK/.github" "$WORK/flags.yaml"
  cp -R "$FIXTURES/app-images/." "$WORK/"
}

write_caller() {
  mkdir -p "$WORK/.github/workflows"
  sed "s/@KORE_SHA@/$1/g" "$FIXTURES/app-images-caller/app-images.yml" > "$WORK/.github/workflows/app-images.yml"
  cp "$FIXTURES/app/flags.json" "$WORK/flags.yaml"
}

change_fixture() {
  printf '<h1>leads, changed</h1>\n' > "$WORK/web/index.html"
  cp "$FIXTURES/app/flags.json" "$WORK/flags.yaml"
}

publish() {
  local key="$1" subject="$2" trailer="$3" apply="$4"
  shift 4
  if [[ -n "$(state_get "$key")" ]]; then
    return
  fi
  "$apply" "$@"
  gitc "$WORK" add -A
  if ! gitc "$WORK" diff --cached --quiet; then
    if [[ -n "$trailer" ]]; then
      gitc "$WORK" commit -q -m "$subject" -m "$trailer"
    else
      gitc "$WORK" commit -q -m "$subject"
    fi
  fi
  gitc "$WORK" push -q "$REMOTE" HEAD:main
  state_set "$key" "$(gitc "$WORK" rev-parse HEAD)"
}

poll_run() {
  local sha="$1" subcommand="${2:-run}" json fields i
  for (( i = 0; i < ${KORE_PROOF_POLLS:-180}; i++ )); do
    json="$(gh run list --repo "$REPO" --commit "$sha" --json databaseId,status,conclusion,url)" \
      || fail "gh could not list the runs of commit $sha in $REPO; rerun run with the same SHA to wait again"
    fields="$(node -e '
const runs = JSON.parse(process.argv[1]);
const run = runs[0];
console.log(!run || run.status !== "completed" ? "pending" : [run.databaseId, run.conclusion || "-", run.url].join(" "));
' "$json")"
    if [[ "$fields" != "pending" ]]; then
      printf '%s\n' "$fields"
      return
    fi
    sleep "${KORE_PROOF_POLL_SECONDS:-20}"
  done
  fail "no finished run for commit $sha in $REPO after the polls; rerun $subcommand with the same SHA to wait again"
}

wait_run() {
  local sha finished
  sha="$(state_get "$1")"
  finished="$(poll_run "$sha")"
  read -r RUN_ID RUN_CONCLUSION RUN_URL <<< "$finished"
}

expect_eval_failure() {
  local view verify failed log
  view="$(gh run view "$RUN_ID" --repo "$REPO" --json jobs)" \
    || fail "gh could not read the jobs of run $RUN_URL; rerun run with the same SHA"
  verify="$(node -e '
const view = JSON.parse(process.argv[1]);
const job = (view.jobs || []).find((item) => item.name === "verify");
console.log(job ? job.conclusion || "-" : "missing");
' "$view")"
  if [[ "$verify" != "success" ]]; then
    fail "run $RUN_URL: the verify job ended $verify, not success, so the proof is not checked; read its log. Fix: $RERUN_GUIDE"
  fi
  failed="$(node -e '
const view = JSON.parse(process.argv[1]);
const steps = (view.jobs || []).filter((job) => job.name !== "verify").flatMap((job) => job.steps || []);
const step = steps.find((item) => item.conclusion === "failure");
console.log(step ? step.name : "");
' "$view")"
  case "$failed" in
    "Evaluate each image"*) ;;
    *) fail "run $RUN_URL did not fail at the eval step: the first failed step was \"${failed:-none}\"; read its log. Fix: $RERUN_GUIDE" ;;
  esac
  log="$(gh run view "$RUN_ID" --repo "$REPO" --log-failed)" \
    || fail "gh could not read the failed log of run $RUN_URL; rerun run with the same SHA"
  if ! grep -q 'no Safety-pattern trailer' <<< "$log"; then
    fail "run $RUN_URL failed at the eval step, but not because of the missing Safety-pattern trailer; read its log. Fix: $RERUN_GUIDE"
  fi
}

run_proof() {
  local sha="$1" recorded
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    fail "run needs the 40-character kore main SHA that the caller pins to; got \"$sha\""
  fi
  mkdir -p "$(dirname "$STATE")"
  touch "$STATE"
  recorded="$(state_get kore)"
  if [[ -n "$recorded" && "$recorded" != "$sha" ]]; then
    fail "the proof state holds kore $recorded, not $sha; $REPO holds that proof, so rerun run with $recorded"
  fi
  if [[ -z "$recorded" ]]; then
    state_set kore "$sha"
  fi
  ensure_repo
  ensure_work
  publish commit-a "chore: start the app" "" copy_fixture
  publish commit-b "ci: call the app images workflow" "" write_caller "$sha"
  if [[ -z "$(state_get run-b)" ]]; then
    wait_run commit-b
    expect_eval_failure
    state_set run-b "$RUN_ID $RUN_CONCLUSION $RUN_URL"
  fi
  publish commit-c "feat: add the new checkout" "Safety-pattern: feature-flagged" change_fixture
  if [[ -z "$(state_get run-c)" ]]; then
    wait_run commit-c
    if [[ "$RUN_CONCLUSION" != "success" ]]; then
      fail "the signed run $RUN_URL ended $RUN_CONCLUSION, not success, so the candidate is not proven; read its log. Fix: $RERUN_GUIDE"
    fi
    state_set run-c "$RUN_ID $RUN_CONCLUSION $RUN_URL"
  fi
  printf 'app-images proof for kore %s in %s\n' "$sha" "$REPO"
  printf 'commit A (fixture, with only the seed-package workflow): %s\n' "$(state_get commit-a)"
  printf 'commit B (caller, no trailer), failed at the eval step: %s; run %s\n' "$(state_get commit-b)" "$(state_get run-b)"
  printf 'commit C (fixture change, Safety-pattern: feature-flagged), succeeded: %s; run %s\n' "$(state_get commit-c)" "$(state_get run-c)"
  printf 'state: %s\n' "$STATE"
}

seed_main() {
  local heads dir
  heads="$(git ls-remote --heads "$REMOTE" main)" \
    || fail "git could not read branch main of $REPO, so nothing was pushed. Fix: check the network and the gh login, then rerun seed"
  if [[ -z "$heads" ]]; then
    fail "branch main of $REPO is empty, so there is no repository to seed. Fix: run the proof first with app-images-proof.sh run <40-character kore main SHA>"
  fi
  dir="$(mktemp -d "${TMPDIR:-/tmp}/app-images-seed.XXXXXX")"
  git clone -q --branch main "$REMOTE" "$dir" \
    || fail "git could not clone branch main of $REPO, so nothing was pushed. Fix: check the network and the gh login, then rerun seed"
  mkdir -p "$dir/.github/workflows"
  cp "$FIXTURES/app-images/.github/workflows/seed-package.yml" "$dir/.github/workflows/seed-package.yml"
  gitc "$dir" add -- .github/workflows/seed-package.yml
  if gitc "$dir" diff --cached --quiet; then
    printf 'seed: branch main of %s already has the seed workflow, so no commit was made\n' "$REPO"
  else
    gitc "$dir" commit -q -m "ci: seed the package workflow [skip ci]"
    gitc "$dir" push -q "$REMOTE" HEAD:main
    printf 'seed: pushed commit %s to branch main of %s\n' "$(gitc "$dir" rev-parse --short HEAD)" "$REPO"
  fi
  rm -rf "$dir"
}

workflow_sign_job() {
  awk '
    /^  sign:/ { on = 1; next }
    /^  [^ ]/ || /^[^ #]/ { on = 0 }
    on
  ' <<< "$1"
}

check_build_only_workflow() {
  local workflow="$1" sign
  if grep -q 'continue-on-error' <<< "$workflow"; then
    fail "the workflow at this SHA has continue-on-error, so a failed sign job could pass and the proof would not show it. Fix: remove continue-on-error from .github/workflows/app-images.yml on main, then rerun build-only with the 40-character SHA of the new main commit"
  fi
  sign="$(workflow_sign_job "$workflow")"
  if [[ -z "$sign" ]]; then
    fail "the workflow at this SHA has no sign job. Fix: restore the sign job in .github/workflows/app-images.yml on main, then rerun build-only with the 40-character SHA of the new main commit"
  fi
  if grep -Eq '^    if:' <<< "$sign"; then
    fail "the workflow at this SHA: the sign job has an if:, so it may skip and the proof would not show a signature. Fix: remove the if: from the sign job in .github/workflows/app-images.yml on main, then rerun build-only with the 40-character SHA of the new main commit"
  fi
  if ! grep -Eq '^    needs: +build-jib *$' <<< "$sign"; then
    fail "the workflow at this SHA: the sign job does not need build-jib. Fix: set needs: build-jib on the sign job in .github/workflows/app-images.yml on main, then rerun build-only with the 40-character SHA of the new main commit"
  fi
}

push_build_only() {
  local sha="$1" heads dir
  heads="$(git ls-remote --heads "$REMOTE" main)" \
    || fail "git could not read branch main of $REPO, so nothing was pushed. Fix: check the network and the gh login, then rerun build-only with the same SHA"
  if [[ -z "$heads" ]]; then
    fail "the fixture main branch is empty, so build-only has nothing to branch from, and nothing was pushed. Fix: run the proof first with run <40-character kore main SHA>, then rerun build-only"
  fi
  dir="$(mktemp -d "${TMPDIR:-/tmp}/app-images-build-only.XXXXXX")"
  gitc "$dir" init -q -b main
  gitc "$dir" fetch -q "$REMOTE" main \
    || fail "git could not fetch branch main of $REPO, so nothing was pushed. Fix: check the network and the gh login, then rerun build-only with the same SHA"
  gitc "$dir" reset -q --hard FETCH_HEAD
  mkdir -p "$dir/.github/workflows"
  cp "$FIXTURES/app-images-build-only/images.json" "$dir/images.json"
  sed "s/@KORE_SHA@/$sha/g" "$FIXTURES/app-images-build-only/app-images.yml" > "$dir/.github/workflows/app-images.yml"
  gitc "$dir" add -A
  gitc "$dir" commit -q -m "ci: build the app images only"
  existing="$(git ls-remote --heads "$REMOTE" build-only)" \
    || fail "git could not read branch build-only of $REPO, so nothing was pushed. Fix: check the network and the gh login, then rerun build-only with the same SHA"
  existing_sha="$(awk '{ print $1 }' <<< "$existing")"
  lease=(--force-with-lease="build-only:$existing_sha")
  if [[ -z "$existing_sha" ]]; then
    lease=()
  fi
  gitc "$dir" push -q "${lease[@]}" "$REMOTE" HEAD:build-only \
    || fail "git could not push branch build-only of $REPO, so no build-only run was added. Fix: check the network and the gh login, then rerun build-only with the same SHA"
  BUILD_ONLY_SHA="$(gitc "$dir" rev-parse HEAD)"
  rm -rf "$dir"
}

job_conclusion() {
  node -e '
const jobs = JSON.parse(process.argv[1]).jobs || [];
const job = jobs.find((item) => item.name === process.argv[2]);
console.log(job ? job.conclusion || "-" : "missing");
' "$1" "$2"
}

expect_build_only_jobs() {
  local view build_image build_jib sign
  view="$(gh run view "$RUN_ID" --repo "$REPO" --json jobs)" \
    || fail "gh could not read the jobs of run $RUN_URL; rerun build-only with the same SHA"
  build_image="$(job_conclusion "$view" "app-images / build-image")"
  build_jib="$(job_conclusion "$view" "app-images / build-jib")"
  sign="$(job_conclusion "$view" "app-images / sign")"
  if [[ "$build_image" != "success" ]]; then
    fail "run $RUN_URL: the build-image job ended $build_image, not success, so the images were not built. Fix: $BUILD_ONLY_GUIDE"
  fi
  if [[ "$build_jib" != "failure" ]]; then
    fail "run $RUN_URL: the build-jib job ended $build_jib, not failure, so the Jib entry was not refused as the build-only proof expects. Fix: $BUILD_ONLY_GUIDE"
  fi
  if [[ "$sign" != "skipped" ]]; then
    fail "run $RUN_URL: the sign job ended $sign, not skipped, so a signature step ran after a failed build-jib. Fix: $BUILD_ONLY_GUIDE"
  fi
  printf 'job results: app-images / build-image %s; app-images / build-jib %s; app-images / sign %s\n' "$build_image" "$build_jib" "$sign"
}

oci_digests() {
  local dir="$1" run="$2" tars tar name digest
  tars=("$dir"/*.tar)
  if [[ ! -e "${tars[0]}" ]]; then
    fail "run $run: the artifact oci-images holds no tar file, so no image digest was printed. Fix: $BUILD_ONLY_GUIDE"
  fi
  for tar in "${tars[@]}"; do
    name="$(basename "$tar")"
    digest="$(crane digest --tarball "$tar")" \
      || fail "crane could not read $name from the artifact oci-images of run $run, so no image digest was printed. Fix: check that crane runs on this host, then rerun build-only with the same SHA"
    if [[ ! "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]; then
      fail "run $run: crane printed no sha256 digest for $name, got \"$digest\". Fix: check that crane reads $name as an image archive, then rerun build-only with the same SHA"
    fi
    printf '%s %s\n' "$name" "$digest"
  done
}

download_digests() {
  local dir
  dir="$(mktemp -d "${TMPDIR:-/tmp}/app-images-digests.XXXXXX")"
  trap "rm -rf -- $(printf '%q' "$dir")" EXIT
  gh run download "$RUN_ID" --repo "$REPO" --name oci-images --dir "$dir" \
    || fail "run $RUN_URL: gh could not download the artifact oci-images, so no image digest was printed. Fix: $BUILD_ONLY_GUIDE"
  oci_digests "$dir" "$RUN_URL"
  rm -rf "$dir"
}

build_only() {
  local sha="$1" visibility workflow
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    fail "build-only needs the 40-character kore main SHA that the caller pins to; got \"$sha\""
  fi
  visibility="$(gh repo view "$REPO" --json isPrivate --jq .isPrivate)" \
    || fail "gh could not read $REPO, so build-only pushed nothing. Fix: log gh in with an account that can read $REPO, or if the repository does not exist, create it as a private repository, then rerun build-only; build-only creates no repository"
  if [[ "$visibility" != "true" ]]; then
    fail "$REPO is public, so build-only refuses it; the proof needs a private repository. Fix: make $REPO private, then rerun build-only"
  fi
  workflow="$(gh api -H 'Accept: application/vnd.github.raw' "repos/corekraft/kore/contents/.github/workflows/app-images.yml?ref=$sha")" \
    || fail "gh could not read .github/workflows/app-images.yml of kore at $sha, so build-only pushed nothing. Fix: check that the SHA is a commit of corekraft/kore and that gh can read it, then rerun build-only"
  check_build_only_workflow "$workflow"
  push_build_only "$sha"
  finished="$(poll_run "$BUILD_ONLY_SHA" build-only)"
  read -r RUN_ID RUN_CONCLUSION RUN_URL <<< "$finished"
  expect_build_only_jobs
  printf 'build-only run of kore %s in %s\n' "$sha" "$REPO"
  printf 'run: %s\n' "$RUN_URL"
  download_digests
}

case "${1:-}" in
  rehearse) rehearse ;;
  run) run_proof "${2:-}" ;;
  build-only) build_only "${2:-}" ;;
  seed) seed_main ;;
  *) fail "usage: app-images-proof.sh rehearse | run <40-character kore main SHA> | build-only <40-character kore main SHA> | seed" ;;
esac
