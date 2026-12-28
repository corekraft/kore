import type { LoginNames } from "./openbao-bootstrap-names.js";

function readLines(names: LoginNames): string[] {
  const reads = [
    ...names.roles.map((name) => ({
      key: `role_${name}`,
      path: `auth/kubernetes/role/${name}`,
    })),
    ...names.policies.map((name) => ({
      key: `policy_${name}`,
      path: `sys/policies/acl/${name}`,
    })),
  ];
  return [
    "missing=0",
    ...reads.flatMap(({ key, path }) => [
      `read_out=$(BAO_TOKEN=$old_token bao read -format=json ${path} 2>&1); read_code=$?`,
      `echo "${key}_code=$read_code"`,
      `if [ "$read_code" -ne 0 ]; then missing=1; printf '${key}_message=%s\\n' "$(printf '%s' "$read_out" | tr '\\n' ' ')"; fi`,
    ]),
    `if [ "$missing" -ne 0 ]; then exit 0; fi`,
  ];
}

export function removalScript(names: LoginNames): string {
  return [
    "read -r JWT",
    "export BAO_ADDR=http://127.0.0.1:8200",
    `login_err=$(mktemp)`,
    `login_out=$(printf '%s' "$JWT" | bao write -field=token auth/bootstrap/login role=bootstrap jwt=- 2>"$login_err"); login_code=$?`,
    `echo "login_code=$login_code"`,
    `if [ "$login_code" -ne 0 ]; then printf 'login_message=%s\\n' "$(tr '\\n' ' ' < "$login_err")"; rm -f "$login_err"; exit 0; fi`,
    `rm -f "$login_err"`,
    `old_token=$login_out`,
    `sanitized_out=$(BAO_TOKEN=$old_token bao read -format=json sys/config/state/sanitized 2>&1); sanitized_code=$?`,
    `echo "sanitized_code=$sanitized_code"`,
    `if [ "$sanitized_code" -ne 0 ]; then printf 'sanitized_message=%s\\n' "$(printf '%s' "$sanitized_out" | tr '\\n' ' ')"; exit 0; fi`,
    ...readLines(names),
    `disable_out=$(BAO_TOKEN=$old_token bao auth disable bootstrap 2>&1); mount_code=$?`,
    `echo "mount_code=$mount_code"`,
    `if [ "$mount_code" -ne 0 ]; then printf 'mount_message=%s\\n' "$(printf '%s' "$disable_out" | tr '\\n' ' ')"; exit 0; fi`,
    `seal_out=$(bao status 2>&1); seal_code=$?`,
    `echo "seal_code=$seal_code"`,
    `if [ "$seal_code" -ne 0 ]; then printf 'seal_message=%s\\n' "$(printf '%s' "$seal_out" | tr '\\n' ' ')"; fi`,
    `old_out=$(BAO_TOKEN=$old_token bao read -format=json sys/config/state/sanitized 2>&1); old_code=$?`,
    `echo "old_code=$old_code"`,
    `if [ "$old_code" -ne 0 ]; then printf 'old_message=%s\\n' "$(printf '%s' "$old_out" | tr '\\n' ' ')"; fi`,
    `second_err=$(mktemp)`,
    `second_out=$(printf '%s' "$JWT" | bao write -field=token auth/bootstrap/login role=bootstrap jwt=- 2>"$second_err"); second_code=$?`,
    `echo "second_code=$second_code"`,
    `if [ "$second_code" -ne 0 ]; then printf 'second_message=%s\\n' "$(tr '\\n' ' ' < "$second_err")"; fi`,
    `rm -f "$second_err"`,
  ].join("\n");
}

export function ordinaryScript(role: string): string {
  return [
    "read -r JWT",
    "export BAO_ADDR=http://127.0.0.1:8200",
    `ordinary_out=$(printf '%s' "$JWT" | bao write -field=token auth/kubernetes/login role=${role} jwt=- 2>&1); ordinary_code=$?`,
    `echo "ordinary_code=$ordinary_code"`,
    `if [ "$ordinary_code" -ne 0 ]; then printf 'ordinary_message=%s\\n' "$(printf '%s' "$ordinary_out" | tr '\\n' ' ')"; fi`,
  ].join("\n");
}
