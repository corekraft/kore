import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findRoot } from "../../src/config/index.js";

export const IDENTITY =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
export const ISSUER = "https://token.actions.githubusercontent.com";
export const CHART_REPO = "ghcr.io/corekraft/kore/charts";
export const NAMES = [
  "opa-authorizer",
  "kore-postgresql-api",
  "kore-policy-templates",
  "kore-policy-constraints",
  "kore-policy-sync",
  "kore-hostname-ownership-templates",
  "kore-hostname-ownership",
  "kore-external-gateway-admission",
];

const FAKE_MISE = `#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "$FAKE_CALLS"
if [ "$1" != "exec" ] || [ "$2" != "--" ]; then
  echo "fake mise: expected exec --, got $*" >&2
  exit 97
fi
shift 2
cmd="$1"
shift
case "$cmd" in
  crane)
    sub="$1"
    shift
    if [ "$sub" != digest ]; then
      echo "fake crane: unsupported subcommand $sub" >&2
      exit 98
    fi
    ref="$1"
    case "$ref" in
      *:kore-link)
        printf 'sha256:%064d\\n' 0
        exit 0
        ;;
    esac
    base="\${ref##*/}"
    name="\${base%%:*}"
    state="$FAKE_STATE/digest-$name"
    [ -f "$state" ] || exit 1
    if [ "\${FAKE_WRONG_DIGEST:-}" = "$name" ]; then
      printf 'sha256:%064d\\n' 1
    else
      cat "$state"
    fi
    exit 0
    ;;
  helm)
    [ "$1" = push ] || exit 98
    file="$2"
    base="\${file##*/}"
    base="\${base%.tgz}"
    name="\${base%-0.0.0-*}"
    if [ "\${FAKE_FAIL_CHART:-}" = "$name" ]; then
      echo "$name: registry refused the push" >&2
      exit 1
    fi
    if [ -n "\${FAKE_WAIT:-}" ]; then
      if [ -n "\${FAKE_TRACK:-}" ]; then
        mkdir -p "$FAKE_ACTIVE"
        : > "$FAKE_ACTIVE/$name"
      fi
      sleep "$FAKE_WAIT"
      if [ -n "\${FAKE_TRACK:-}" ]; then
        find "$FAKE_ACTIVE" -type f | wc -l >> "$FAKE_ACTIVE_COUNTS"
        rm -f "$FAKE_ACTIVE/$name"
      fi
    fi
    digest="$(jq -r --arg n "$name" '.[$n]' "$FAKE_DIGESTS")"
    printf '%s\\n' "$digest" > "$FAKE_STATE/digest-$name"
    echo "Digest: $digest"
    exit 0
    ;;
  cosign)
    sub="$1"
    shift
    if [ "$sub" = initialize ]; then
      [ -n "\${TUF_ROOT:-}" ] || exit 2
      mkdir -p "$TUF_ROOT"
      : > "$TUF_ROOT/trusted_root.json"
      echo "$sub - \${TUF_ROOT:-unset}" >> "$FAKE_TUF"
      exit 0
    fi
    ref="\${@: -1}"
    base="\${ref%@*}"
    name="\${base##*/}"
    echo "$sub $name \${TUF_ROOT:-unset}" >> "$FAKE_TUF"
    if [ "$sub" = sign ]; then
      if [ "\${FAKE_FAIL_CHART:-}" = "$name" ]; then
        echo "$name: signing failed" >&2
        exit 1
      fi
      echo "$ref" >> "$FAKE_SIGNS"
      exit 0
    fi
    if [ "$sub" = verify ]; then
      if [ -n "\${FAKE_FAIL_VERIFY:-}" ]; then
        case ",$FAKE_FAIL_VERIFY," in
          *",$name,"*)
            echo "$name: signature verification failed" >&2
            exit 1
            ;;
        esac
      fi
      if [ -n "\${FAKE_VERIFY_WAIT:-}" ]; then
        if [ -n "\${FAKE_TRACK:-}" ]; then
          mkdir -p "$FAKE_ACTIVE"
          : > "$FAKE_ACTIVE/$name"
        fi
        sleep "$FAKE_VERIFY_WAIT"
        if [ -n "\${FAKE_TRACK:-}" ]; then
          find "$FAKE_ACTIVE" -type f | wc -l >> "$FAKE_ACTIVE_COUNTS"
          rm -f "$FAKE_ACTIVE/$name"
        fi
      fi
      echo "$name: verified" >&2
      echo "$ref" >> "$FAKE_VERIFIES"
      exit 0
    fi
    echo "fake cosign: unsupported subcommand $sub" >&2
    exit 98
    ;;
esac
echo "fake mise: unsupported command $cmd" >&2
exit 99
`;

export type Row = { name: string; version: string; file: string };
const dirs: string[] = [];

export function cleanupWorkspaces(): void {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function rowsFor(names: string[]): Row[] {
  return names.map((name, index) => {
    const version = `0.0.0-${(index + 1).toString(16).padStart(12, "0")}`;
    return { name, version, file: `${name}-${version}.tgz` };
  });
}

export function digestOf(row: Row): string {
  const digest = createHash("sha256")
    .update(`${row.name}@${row.version}`)
    .digest("hex");
  return `sha256:${digest}`;
}

async function workspace(rows: Row[]) {
  const root = await findRoot();
  const dir = mkdtempSync(join(tmpdir(), "kore-chart-parallel-"));
  dirs.push(dir);
  const bin = join(dir, "bin");
  const state = join(dir, "state");
  mkdirSync(bin);
  mkdirSync(state);
  const mise = join(bin, "mise");
  writeFileSync(mise, FAKE_MISE);
  chmodSync(mise, 0o755);
  const digests = join(dir, "digests.json");
  writeFileSync(
    digests,
    JSON.stringify(
      Object.fromEntries(rows.map((row) => [row.name, digestOf(row)])),
    ),
  );
  writeFileSync(
    join(dir, "packaged.ndjson"),
    `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`,
  );
  const paths = {
    root,
    dir,
    packaged: join(dir, "packaged.ndjson"),
    entries: join(dir, "entries.ndjson"),
    lock: join(dir, "platform-charts.lock.json"),
  };
  const env = {
    ...process.env,
    HOME: dir,
    PATH: `${bin}:${process.env["PATH"] ?? ""}`,
    CHARTS: CHART_REPO,
    IDENTITY,
    ISSUER,
    GITHUB_STEP_SUMMARY: join(dir, "summary"),
    FAKE_STATE: state,
    FAKE_DIGESTS: digests,
    FAKE_CALLS: join(dir, "calls"),
    FAKE_SIGNS: join(dir, "signs"),
    FAKE_VERIFIES: join(dir, "verifies"),
    FAKE_TUF: join(dir, "tuf_log"),
    FAKE_ACTIVE: join(dir, "active"),
    FAKE_ACTIVE_COUNTS: join(dir, "active-counts"),
  };
  return { ...paths, env };
}

export function lines(path: string): string[] {
  return existsSync(path)
    ? readFileSync(path, "utf8").split("\n").filter(Boolean)
    : [];
}

export function failureOf(result: ReturnType<typeof spawnSync>): string {
  return `${String(result.stderr ?? "")}${result.error?.message ?? ""}`;
}

export async function runPublish(
  rows: Row[],
  mode: "tag" | "main",
  extra: Record<string, string> = {},
) {
  const paths = await workspace(rows);
  const started = Date.now();
  const result = spawnSync(
    join(paths.root, ".github/scripts/publish-platform-charts.sh"),
    [mode],
    { cwd: paths.dir, encoding: "utf8", env: { ...paths.env, ...extra } },
  );
  return {
    ...paths,
    result,
    elapsedMs: Date.now() - started,
    entriesText: existsSync(paths.entries)
      ? readFileSync(paths.entries, "utf8")
      : undefined,
    summary: lines(paths.env.GITHUB_STEP_SUMMARY),
  };
}

export async function runVerify(
  rows: Row[],
  extra: Record<string, string> = {},
) {
  const paths = await workspace(rows);
  writeFileSync(
    paths.lock,
    JSON.stringify({
      version: 1,
      authorizedSigners: [IDENTITY],
      entries: Object.fromEntries(
        rows.map((row) => [
          row.name,
          {
            chart: `${CHART_REPO}/${row.name}`,
            version: row.version,
            digest: digestOf(row),
            signer: IDENTITY,
          },
        ]),
      ),
    }),
  );
  const started = Date.now();
  const result = spawnSync(
    join(paths.root, ".github/scripts/verify-platform-charts-lock.sh"),
    [],
    { cwd: paths.dir, encoding: "utf8", env: { ...paths.env, ...extra } },
  );
  return {
    ...paths,
    result,
    elapsedMs: Date.now() - started,
    summary: lines(paths.env.GITHUB_STEP_SUMMARY),
  };
}
