import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanGitEnv } from "../src/testing/index.js";

export const WRAPPER = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../infra/hosts/vps/roles/agents/files/gh-reader-wrapper",
);

export const READER_TOKEN = "ghs_readertoken";

const FAKE_GH = `#!/usr/bin/env bash
printf 'token=%s args=%s\\n' "\${GH_TOKEN-none}" "$*"
`;

const FAKE_KEYCTL = `#!/usr/bin/env bash
ring="$FAKE_RING"
case "$1" in
  timeout) exit "\${FAKE_TIMEOUT_EXIT:-0}" ;;
  unlink) rm -f "$ring/$2" ;;
  search) [ -f "$ring/$4" ] && printf '%s\\n' "$4" ;;
  pipe) cat "$ring/$2" ;;
  padd) cat > "$ring/$3"; printf '%s\\n' "$3" ;;
esac
`;

const FAKE_FLOCK = `#!/usr/bin/env bash
exit 0
`;

const FAKE_MINT = `#!/usr/bin/env bash
printf 'minted\\n' >> "$FAKE_MINT_LOG"
printf '%s' "$FAKE_TOKEN"
printf '%s' "\${FAKE_MINT_STDERR:-}" >&2
exit "\${FAKE_MINT_EXIT:-0}"
`;

export interface Box {
  readonly root: string;
  readonly mintLog: string;
  readonly env: Record<string, string>;
}

const script = (path: string, text: string): void => {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

export function box(mode: "on" | "off" = "on"): Box {
  const root = mkdtempSync(join(tmpdir(), "gh-reader-"));
  const bin = join(root, "bin");
  const ring = join(root, "ring");
  mkdirSync(bin);
  mkdirSync(ring);
  script(join(root, "real-gh"), FAKE_GH);
  script(join(bin, "keyctl"), FAKE_KEYCTL);
  script(join(bin, "flock"), FAKE_FLOCK);
  script(join(root, "mint"), FAKE_MINT);
  const mintLog = join(root, "mint.log");
  return {
    root,
    mintLog,
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      HOME: root,
      XDG_RUNTIME_DIR: join(root, "run"),
      KORE_GH_REAL: join(root, "real-gh"),
      KORE_GH_READER: mode,
      KORE_GH_READER_MINT: join(root, "mint"),
      KORE_GH_READER_CONFIG: join(root, "absent.conf"),
      FAKE_TOKEN: READER_TOKEN,
      FAKE_RING: ring,
      FAKE_MINT_LOG: mintLog,
    },
  };
}

export function gh(
  where: Box,
  args: string[],
  extra: Record<string, string> = {},
  cwd: string = where.root,
): { stdout: string; stderr: string; status: number | null } {
  mkdirSync(join(where.root, "run"), { recursive: true });
  const result = spawnSync("bash", [WRAPPER, ...args], {
    env: cleanGitEnv({ ...where.env, ...extra }),
    cwd,
    encoding: "utf8",
  });
  return {
    stdout: result.stdout,
    stderr: result.stderr,
    status: result.status,
  };
}

export const heldKeys = (where: Box): string[] =>
  readdirSync(join(where.root, "ring"));

export const mints = (where: Box): number =>
  existsSync(where.mintLog)
    ? readFileSync(where.mintLog, "utf8").split("\n").filter(Boolean).length
    : 0;

export const removeBox = (where: Box): void => {
  rmSync(where.root, { recursive: true, force: true });
};
