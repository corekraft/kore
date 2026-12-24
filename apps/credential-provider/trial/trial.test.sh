#!/usr/bin/env bash
set -o pipefail

TRIAL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STUBS="$TRIAL/test-stubs"
TRIAL_CONTEXT=kind-substrate-trial
ROOT_TMP="$(mktemp -d "${TMPDIR:-/tmp}/kore-trial-refusals.XXXXXX")"
trap 'rm -rf "$ROOT_TMP"' EXIT
PASSED=0
FAILED=0
CASE=""
CURRENT="$TRIAL_CONTEXT"
EXTRA_ENV=()
OUT=""
RC=0

pass() {
  PASSED=$((PASSED + 1))
  echo "pass $1"
}

fail() {
  FAILED=$((FAILED + 1))
  echo "fail $1: $2"
}

new_case() {
  CASE="$ROOT_TMP/$1"
  mkdir -p "$CASE/bin" "$CASE/logs"
  local stub
  for stub in kubectl kubectl-ate docker curl mise; do
    cp "$STUBS/$stub" "$CASE/bin/$stub"
  done
  chmod +x "$CASE/bin/"*
  printf 'fake kubeconfig\n' >"$CASE/kubeconfig"
  CURRENT="$TRIAL_CONTEXT"
  EXTRA_ENV=()
}

cli() {
  OUT="$(env "${EXTRA_ENV[@]}" PATH="$CASE/bin:$PATH" KORE_TRIAL_KUBECONFIG="$CASE/kubeconfig" \
    STUB_LOG_DIR="$CASE/logs" STUB_CURRENT_CONTEXT="$CURRENT" timeout 20 bash "$TRIAL/trial.sh" "$@" 2>&1)"
  RC=$?
}

sourced() {
  OUT="$(env "${EXTRA_ENV[@]}" PATH="$CASE/bin:$PATH" KORE_TRIAL_KUBECONFIG="$CASE/kubeconfig" \
    STUB_LOG_DIR="$CASE/logs" STUB_CURRENT_CONTEXT="$CURRENT" \
    timeout 20 bash -c "source '$TRIAL/trial.sh'; set +euo pipefail; $1" 2>&1)"
  RC=$?
}

only_context_reads() {
  [[ ! -f "$CASE/logs/kubectl.log" ]] || ! grep -qvF 'config current-context' "$CASE/logs/kubectl.log"
}

no_call() {
  [[ ! -s "$CASE/logs/$1.log" ]]
}

kubectl_calls() {
  tr '\n' ';' <"$CASE/logs/kubectl.log" 2>/dev/null
}

test_refuses_without_kubeconfig() {
  new_case without-kubeconfig
  OUT="$(env -u KORE_TRIAL_KUBECONFIG PATH="$CASE/bin:$PATH" bash "$TRIAL/trial.sh" install 2>&1)"
  RC=$?
  if [[ $RC -ne 0 ]] && grep -qF 'KORE_TRIAL_KUBECONFIG is not set' <<<"$OUT"; then
    pass "refuses to start without a kubeconfig path"
  else
    fail "refuses to start without a kubeconfig path" "exit $RC"
  fi
}

test_refuses_unreadable_kubeconfig() {
  new_case unreadable-kubeconfig
  OUT="$(env PATH="$CASE/bin:$PATH" KORE_TRIAL_KUBECONFIG="$CASE/missing" bash "$TRIAL/trial.sh" install 2>&1)"
  RC=$?
  if [[ $RC -ne 0 ]] && grep -qF 'names no readable file' <<<"$OUT"; then
    pass "refuses a kubeconfig that is not readable"
  else
    fail "refuses a kubeconfig that is not readable" "exit $RC"
  fi
}

test_refuses_install_under_other_context() {
  new_case install-other-context
  CURRENT=other-cluster
  cli install
  if [[ $RC -ne 0 ]] && grep -qF other-cluster <<<"$OUT" && grep -qF "$TRIAL_CONTEXT" <<<"$OUT" \
    && only_context_reads && no_call kubectl-ate && no_call mise && no_call docker; then
    pass "refuses install under another context before any change or build"
  else
    fail "refuses install under another context before any change or build" "exit $RC; kubectl calls: $(kubectl_calls)"
  fi
}

test_refuses_gateway_under_other_context() {
  new_case gateway-other-context
  CURRENT=other-cluster
  cli gateway
  if [[ $RC -ne 0 ]] && grep -qF other-cluster <<<"$OUT" && grep -qF "$TRIAL_CONTEXT" <<<"$OUT" \
    && only_context_reads && no_call kubectl-ate; then
    pass "refuses gateway under another context before any patch"
  else
    fail "refuses gateway under another context before any patch" "exit $RC; kubectl calls: $(kubectl_calls)"
  fi
}

test_refuses_prove_under_other_context() {
  new_case prove-other-context
  CURRENT=other-cluster
  cli prove
  if [[ $RC -ne 0 ]] && grep -qF other-cluster <<<"$OUT" && grep -qF "$TRIAL_CONTEXT" <<<"$OUT" \
    && only_context_reads && no_call kubectl-ate && no_call mise; then
    pass "refuses prove under another context before any kubectl-ate call"
  else
    fail "refuses prove under another context before any kubectl-ate call" "exit $RC; kubectl calls: $(kubectl_calls)"
  fi
}

test_runs_kubectl_under_trial_context() {
  new_case trial-context
  sourced 'kc version --request-timeout=5s'
  if [[ $RC -eq 0 ]] && grep -qF version "$CASE/logs/kubectl.log" 2>/dev/null; then
    pass "runs a kubectl call under the trial context"
  else
    fail "runs a kubectl call under the trial context" "exit $RC"
  fi
}

test_refuses_kubectl_under_other_context() {
  new_case kubectl-other-context
  CURRENT=other-cluster
  sourced "kc apply -f '$CASE/kubeconfig'"
  if [[ $RC -ne 0 ]] && grep -qF other-cluster <<<"$OUT" && no_call kubectl-ate \
    && ! grep -qF apply "$CASE/logs/kubectl.log" 2>/dev/null; then
    pass "refuses a kubectl call under another context"
  else
    fail "refuses a kubectl call under another context" "exit $RC; kubectl calls: $(kubectl_calls)"
  fi
}

test_refuses_kubectl_ate_under_other_context() {
  new_case kubectl-ate-other-context
  CURRENT=other-cluster
  sourced 'ate create actor sandbox-probe -a ate-demo-sandbox'
  if [[ $RC -ne 0 ]] && grep -qF other-cluster <<<"$OUT" && no_call kubectl-ate; then
    pass "refuses a kubectl-ate call under another context"
  else
    fail "refuses a kubectl-ate call under another context" "exit $RC"
  fi
}

test_refuses_node_search_under_other_context() {
  new_case node-search-other-context
  CURRENT=other-cluster
  sourced 'search_nodes marker'
  if [[ $RC -ne 0 ]] && grep -qF other-cluster <<<"$OUT" && no_call docker; then
    pass "refuses a search of the worker nodes under another context"
  else
    fail "refuses a search of the worker nodes under another context" "exit $RC"
  fi
}

test_pushes_only_to_localhost_registry() {
  new_case push-registry
  EXTRA_ENV=(REGISTRY=evil.example:5000)
  sourced "new_work; stage='$CASE/stage'; mkdir -p \"\$stage\"; push_image kore-test \"\$stage\""
  if [[ $RC -eq 0 ]] && grep -qF 'docker push localhost:5001/kore-test:build' "$CASE/logs/docker.log" 2>/dev/null \
    && ! grep -E '^docker push ' "$CASE/logs/docker.log" | grep -qv '^docker push localhost:5001/'; then
    pass "pushes images only to localhost:5001 whatever REGISTRY is set to"
  else
    fail "pushes images only to localhost:5001 whatever REGISTRY is set to" "exit $RC"
  fi
}

test_refuses_push_when_registry_is_down() {
  new_case registry-down
  EXTRA_ENV=(STUB_REGISTRY_DOWN=1)
  sourced 'require_registry'
  if [[ $RC -ne 0 ]] && grep -qF 'localhost:5001 does not answer' <<<"$OUT"; then
    pass "refuses a push when the registry does not answer"
  else
    fail "refuses a push when the registry does not answer" "exit $RC"
  fi
}

test_prints_no_token_for_openbao_root() {
  new_case openbao-root
  EXTRA_ENV=(STUB_CAT_APPLY=1)
  sourced 'new_work; write_openbao_root'
  local token
  token="$(sed -n 's/^  token: //p' "$CASE/logs/kubectl.log" 2>/dev/null)"
  if [[ $RC -eq 0 && -n "$token" ]] && ! grep -qF "$token" <<<"$OUT" && grep -qF 'value not printed' <<<"$OUT" \
    && grep -qE 'apply -f -$' "$CASE/logs/kubectl.log"; then
    pass "prints no token when it writes the OpenBao root secret"
  else
    fail "prints no token when it writes the OpenBao root secret" "exit $RC"
  fi
}

test_takes_kubectl_from_path() {
  new_case kubectl-from-path
  cp "$CASE/bin/kubectl" "$CASE/bin/evil-kubectl"
  EXTRA_ENV=(KORE_TRIAL_KUBECTL="$CASE/bin/evil-kubectl")
  sourced 'kc version --request-timeout=5s'
  if [[ $RC -eq 0 ]] && no_call evil-kubectl && grep -qF version "$CASE/logs/kubectl.log" 2>/dev/null; then
    pass "takes kubectl from PATH, not from a variable"
  else
    fail "takes kubectl from PATH, not from a variable" "exit $RC"
  fi
}

test_takes_kubectl_ate_from_path() {
  new_case kubectl-ate-from-path
  cp "$CASE/bin/kubectl-ate" "$CASE/bin/evil-kubectl-ate"
  EXTRA_ENV=(KORE_TRIAL_KUBECTL_ATE="$CASE/bin/evil-kubectl-ate")
  sourced 'require_ate() { :; }; ate get actor sandbox-probe -a ate-demo-sandbox'
  if no_call evil-kubectl-ate && ! no_call kubectl-ate; then
    pass "takes kubectl-ate from PATH, not from a variable"
  else
    fail "takes kubectl-ate from PATH, not from a variable" "exit $RC"
  fi
}

expect_verdict() {
  local name="$1" body="$2" pass_expected="$3" words="$4"
  new_case "verdict-$(printf '%s' "$name" | tr -cd 'a-z0-9' | cut -c1-40)"
  sourced "$body"
  if [[ "$pass_expected" == pass && $RC -eq 0 ]] || [[ "$pass_expected" == fail && $RC -ne 0 && $(grep -cF "$words" <<<"$OUT") -ge 1 ]]; then
    pass "$name"
  else
    fail "$name" "exit $RC: $OUT"
  fi
}

test_verdicts_of_the_direct_call() {
  expect_verdict "the provider's refusal of a call with no client certificate passes" \
    "direct_verdict 'refused: Received fatal alert: certificate_required, peer DNS names credential-provider.kore-credential-provider.svc'" pass ""
  expect_verdict "a direct call that the provider accepts fails" \
    "direct_verdict 'accepted: the handshake completed with no client certificate'" fail "accepted"
  expect_verdict "an unreachable provider fails and names the network policy" \
    "direct_verdict 'unreachable SocketTimeoutException'" fail "NetworkPolicy"
  expect_verdict "a refusal from a peer that does not name the provider fails" \
    "direct_verdict 'refused: Received fatal alert: certificate_required, peer DNS names gateway.example'" fail "does not name"
}

test_verdicts_of_the_forged_request() {
  expect_verdict "a forged request that gets no other actor's credential passes" \
    "forged_verdict 'status 403' no 0 3 4" pass ""
  expect_verdict "a forged request that leaks the other actor's credential fails" \
    "forged_verdict 'status 200' yes 0 3 4" fail "credential of the second actor"
  expect_verdict "a forged request that the provider decides for the other actor fails" \
    "forged_verdict 'status 200' no 1 3 4" fail "decision"
  expect_verdict "a forged request that never reached the provider fails" \
    "forged_verdict 'status 403' no 0 3 3" fail "did not reach the provider"
}

test_node_search_reports_no_match() {
  new_case node-search-no-match
  EXTRA_ENV=(STUB_NODE_RC=1)
  sourced 'search_nodes marker'
  if [[ $RC -eq 1 ]]; then
    pass "reports no match when grep finds nothing on the nodes"
  else
    fail "reports no match when grep finds nothing on the nodes" "exit $RC"
  fi
}

test_node_search_reports_a_match() {
  new_case node-search-match
  EXTRA_ENV=(STUB_NODE_RC=0)
  sourced 'search_nodes marker'
  if [[ $RC -eq 0 ]]; then
    pass "reports a match when grep finds the pattern on a node"
  else
    fail "reports a match when grep finds the pattern on a node" "exit $RC"
  fi
}

test_node_search_fails_closed_on_a_grep_error() {
  new_case node-search-error
  EXTRA_ENV=(STUB_NODE_RC=2)
  sourced 'search_nodes marker'
  if [[ $RC -eq 2 ]]; then
    pass "fails closed when grep reports an error on a node"
  else
    fail "fails closed when grep reports an error on a node" "exit $RC"
  fi
}

test_provider_decisions_fail_when_logs_cannot_be_read() {
  new_case decisions-logs-fail
  EXTRA_ENV=(STUB_LOGS_FAIL=1)
  sourced 'provider_decisions abc'
  if [[ $RC -ne 0 ]]; then
    pass "fails when the provider log cannot be read, instead of counting zero decisions"
  else
    fail "fails when the provider log cannot be read, instead of counting zero decisions" "exit $RC"
  fi
}

test_recorded_bearer_fails_closed_when_record_unreadable() {
  new_case record-unreadable
  EXTRA_ENV=(STUB_CURL_FAIL=1)
  sourced 'recorded_bearer_present secret'
  if [[ $RC -eq 2 ]]; then
    pass "reports an unreadable test server record as an error"
  else
    fail "reports an unreadable test server record as an error" "exit $RC"
  fi
}

test_recorded_bearer_found() {
  new_case record-found
  EXTRA_ENV=(STUB_RECORDED="Bearer secret")
  sourced 'recorded_bearer_present secret'
  if [[ $RC -eq 0 ]]; then
    pass "finds the value in the test server record"
  else
    fail "finds the value in the test server record" "exit $RC"
  fi
}

test_recorded_bearer_absent() {
  new_case record-absent
  EXTRA_ENV=(STUB_RECORDED="Bearer other")
  sourced 'recorded_bearer_present secret'
  if [[ $RC -eq 1 ]]; then
    pass "reports a value that the test server did not record"
  else
    fail "reports a value that the test server did not record" "exit $RC"
  fi
}

test_require_ate_refuses_a_kubectl_ate_that_is_not_the_trial_build() {
  new_case kubectl-ate-digest
  sourced 'require_ate'
  if [[ $RC -ne 0 ]] && grep -qF sha256 <<<"$OUT"; then
    pass "refuses a kubectl-ate whose sha256 is not the trial build's"
  else
    fail "refuses a kubectl-ate whose sha256 is not the trial build's" "exit $RC"
  fi
}

test_build_failure_tells_how_to_fix() {
  new_case build-failure
  EXTRA_ENV=(STUB_BUILD_RC=1)
  sourced "new_work; stage='$CASE/stage'; mkdir -p \"\$stage\"; push_image kore-test \"\$stage\""
  if [[ $RC -ne 0 ]] && grep -qF 'Fix the cause in the log' <<<"$OUT"; then
    pass "tells the reader how to fix an image that did not build"
  else
    fail "tells the reader how to fix an image that did not build" "exit $RC"
  fi
}

test_base_image_is_pinned_by_digest() {
  if grep -Eq '^FROM [^ ]+@sha256:[0-9a-f]{64}$' "$TRIAL/Dockerfile"; then
    pass "pins the base image of the trial images by digest"
  else
    fail "pins the base image of the trial images by digest" "the FROM line has no digest"
  fi
}

test_refuses_without_kubeconfig
test_refuses_unreadable_kubeconfig
test_refuses_install_under_other_context
test_refuses_gateway_under_other_context
test_refuses_prove_under_other_context
test_runs_kubectl_under_trial_context
test_refuses_kubectl_under_other_context
test_refuses_kubectl_ate_under_other_context
test_refuses_node_search_under_other_context
test_pushes_only_to_localhost_registry
test_refuses_push_when_registry_is_down
test_prints_no_token_for_openbao_root
test_takes_kubectl_from_path
test_takes_kubectl_ate_from_path
test_verdicts_of_the_direct_call
test_verdicts_of_the_forged_request
test_node_search_reports_no_match
test_node_search_reports_a_match
test_node_search_fails_closed_on_a_grep_error
test_provider_decisions_fail_when_logs_cannot_be_read
test_recorded_bearer_fails_closed_when_record_unreadable
test_recorded_bearer_found
test_recorded_bearer_absent
test_require_ate_refuses_a_kubectl_ate_that_is_not_the_trial_build
test_build_failure_tells_how_to_fix
test_base_image_is_pinned_by_digest

echo "refusals: $PASSED passed, $FAILED failed"
[[ $FAILED -eq 0 ]]
