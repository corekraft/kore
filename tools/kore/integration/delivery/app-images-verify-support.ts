import { fileURLToPath } from "node:url";

export const script = fileURLToPath(
  new URL("./app-images-verify.sh", import.meta.url),
);
export const repo = "corekraft/example-app-images";
export const registry = "ghcr.io";
export const base = `${registry}/${repo}`;
export const sha = "c".repeat(40);
export const tag = `1.2.3_${"c".repeat(12)}`;
export const identity =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@" +
  "a".repeat(40);
export const unlistedIdentity =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@" +
  "0".repeat(40);
export const appIdentity =
  "https://github.com/corekraft/example-app-images/.github/workflows/app-images.yml@refs/heads/main";
export const digests = {
  web: `sha256:${"a".repeat(64)}`,
  api: `sha256:${"b".repeat(64)}`,
};
export const appDigest = `sha256:${"e".repeat(64)}`;
export const appSigned = `${base}/app-signed@${appDigest}`;

export function signedBy(ref: string, signer: string): string {
  return `${ref} ${signer}`;
}

export const dockerStub = [
  "#!/usr/bin/env bash",
  'echo "docker $*" >> "$STUB_LOG"',
  'ref="$4"',
  'if grep -qxF "$ref" "$STUB_DIR/docker-broken"; then echo "ERROR: connection refused" >&2; exit 1; fi',
  'digest="$(awk -v r="$ref" \'$1 == r { print $2 }\' "$STUB_DIR/resolves")"',
  'if [[ -n "$digest" ]]; then echo "$digest"; exit 0; fi',
  'echo "ERROR: $ref: not found" >&2',
  "exit 1",
];

export const cosignStub = [
  "#!/usr/bin/env bash",
  'echo "cosign $*" >> "$STUB_LOG"',
  'ref="${*: -1}"',
  'id=""',
  'prev=""',
  'for arg in "$@"; do if [[ "$prev" == "--certificate-identity" ]]; then id="$arg"; fi; prev="$arg"; done',
  'if grep -qxF "$ref $id" "$STUB_DIR/cosign-broken"; then echo "Error: connection reset" >&2; exit 1; fi',
  'if [[ "$1" == "verify-attestation" ]]; then',
  '  grep -qxF "$ref $id" "$STUB_DIR/signed" && ! grep -qxF "$ref" "$STUB_DIR/attestation-missing" && exit 0',
  '  echo "Error: no matching attestations: " >&2; exit 1',
  "fi",
  'if grep -qxF "$ref" "$STUB_DIR/cosign-mismatch"; then echo "Error: no matching signatures:" >&2; exit 1; fi',
  'grep -qxF "$ref $id" "$STUB_DIR/signed" && exit 0',
  'if cut -d" " -f1 "$STUB_DIR/signed" | grep -qxF "$ref"; then',
  '  text="$(awk -F"\t" -v k="$ref $id" \'$1 == k { print $2 }\' "$STUB_DIR/refusal-text")"',
  '  if [[ -z "$text" ]]; then text="no matching attestations: failed to verify certificate identity: no matching CertificateIdentity found, last error: expected SAN value \\"$id\\", got \\"signer\\""; fi',
  '  echo "Error: $text" >&2; echo "error during command execution: $text" >&2; exit 1',
  "fi",
  'echo "Error: no signatures found" >&2',
  'echo "error during command execution: no signatures found" >&2',
  "exit 10",
];

export const miseStub = ["#!/usr/bin/env bash", "shift 2", 'exec "$@"'];

export const ghStub = [
  "#!/usr/bin/env bash",
  'echo "gh $*" >> "$STUB_LOG"',
  'if [[ -e "$STUB_DIR/log-unreadable" && "$*" == *"/logs"* ]]; then echo "gh: unreadable" >&2; exit 1; fi',
  'if [[ "$*" == *"/logs"* && "$*" != *"--allow-escape-sequences"* ]]; then echo "gh: the response contains terminal escape sequences; pass --allow-escape-sequences to output it anyway" >&2; exit 1; fi',
  'case "$1 $2" in',
  '  "run view") echo "gh: run $3 is still in progress; its log is not available" >&2; exit 1 ;;',
  '  "api "*) case "$*" in *"/jobs/"*"/logs"*) cat "$STUB_DIR/sign.log" ;; *"/jobs"*) if [[ -e "$STUB_DIR/jobs-unreadable" ]]; then echo "gh: forbidden" >&2; exit 1; fi; cat "$STUB_DIR/jobs.json" ;; *) exit 1 ;; esac ;;',
  "  *) exit 1 ;;",
  "esac",
];

export function digestLine(name: string, digest: string): string {
  return `{"name":"${name}","ref":"${base}/${name}","digest":"${digest}","carriesPlan":false}`;
}

export function resolvedBoth(): string[] {
  return [
    `${base}/web@${digests.web} ${digests.web}`,
    `${base}/api@${digests.api} ${digests.api}`,
  ];
}

export function pushedBoth(): string[] {
  return [digestLine("web", digests.web), digestLine("api", digests.api)];
}

export const tagsBoth = [
  `${base}/web:${tag} ${digests.web}`,
  `${base}/api:${tag} ${digests.api}`,
];

export const signedBoth = [
  signedBy(`${base}/web@${digests.web}`, identity),
  signedBy(`${base}/api@${digests.api}`, identity),
];
