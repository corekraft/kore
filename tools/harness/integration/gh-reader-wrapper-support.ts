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

export const WRAPPER = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../infra/hosts/vps/roles/agents/files/gh-reader-wrapper",
);

export const READER_TOKEN = "ghs_readertoken";
export const GITHUB_TOKEN_LIFETIME_SECONDS = 3600;

const FAKE_GH = `#!/usr/bin/env bash
printf 'token=%s args=%s\\n' "\${GH_TOKEN-none}" "$*"
`;

const FAKE_KEYCTL = `#!/usr/bin/env bash
ring="$FAKE_RING"
case "$1" in
  search) [ -f "$ring/$4" ] && printf '%s\\n' "$4" ;;
  pipe) cat "$ring/$2" ;;
  padd) cat > "$ring/$3"; printf '%s\\n' "$3" ;;
  timeout) printf '%s %s\\n' "$2" "$3" >> "$ring/.timeouts" ;;
esac
`;

const FAKE_MINT = `#!/usr/bin/env bash
printf 'minted\\n' >> "$FAKE_MINT_LOG"
if [ -f "$FAKE_MINT_FAILS" ]; then
  echo 'Could not mint a kore-reader installation token.' >&2
  exit 1
fi
printf '%s' "$FAKE_TOKEN"
`;

export interface Box {
  readonly root: string;
  readonly ring: string;
  readonly mintLog: string;
  readonly mintFails: string;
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
  script(join(root, "mint"), FAKE_MINT);
  const mintLog = join(root, "mint.log");
  const mintFails = join(root, "mint.fails");
  return {
    root,
    ring,
    mintLog,
    mintFails,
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
      FAKE_MINT_FAILS: mintFails,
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
    env: { ...where.env, ...extra },
    cwd,
    encoding: "utf8",
  });
  return {
    stdout: result.stdout,
    stderr: result.stderr,
    status: result.status,
  };
}

export const mints = (where: Box): number =>
  existsSync(where.mintLog)
    ? readFileSync(where.mintLog, "utf8").split("\n").filter(Boolean).length
    : 0;

export const timeouts = (where: Box): number[] => {
  const file = join(where.ring, ".timeouts");
  return existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => Number(line.split(" ")[1]))
    : [];
};

export const forgetToken = (where: Box): void => {
  rmSync(join(where.ring, "kore-reader-token"), { force: true });
};

export function filesHolding(where: Box, text: string): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (path === where.ring) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(path);
      } else if (readFileSync(path, "utf8").includes(text)) {
        found.push(path);
      }
    }
  };
  walk(where.root);
  return found;
}

export const removeBox = (where: Box): void => {
  rmSync(where.root, { recursive: true, force: true });
};
