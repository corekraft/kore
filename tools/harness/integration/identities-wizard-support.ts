import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const WIZARD = resolve(
  import.meta.dirname,
  "..",
  "wizards",
  "identities.sh",
);
export const PAT = "github_pat_judge_secret_value";
export const PEM =
  "-----BEGIN PRIVATE KEY-----\nMIItestkeymaterial\n-----END PRIVATE KEY-----\n";

const scratch: string[] = [];

export function removeScratch(): void {
  for (const dir of scratch.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface Sandbox {
  bin: string;
  home: string;
  cwd: string;
  pem: string;
  calls: string;
  securityStdin: string;
  present: string;
  values: string;
  sshStdin: string;
  overlay: string;
}

export function setJudgeQueue(box: Sandbox, on: boolean): void {
  writeFileSync(box.overlay, `{\n  "judge-queue": ${on}\n}\n`);
}

function writeFixture(path: string, body: string): string {
  writeFileSync(path, body);
  return path;
}

export function sandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), "kore-wizard-"));
  scratch.push(root);
  const bin = join(root, "bin");
  const home = join(root, "home");
  const cwd = join(root, "cwd");
  for (const dir of [bin, home, cwd]) {
    spawnSync("mkdir", ["-p", dir]);
  }
  const pem = writeFixture(join(root, "downloaded.pem"), PEM);
  const calls = join(root, "calls.log");
  const securityStdin = join(root, "security-stdin.log");
  const present = join(root, "present.txt");
  writeFileSync(present, "");
  const values = join(root, "values.txt");
  writeFileSync(values, "");
  const sshStdin = join(root, "ssh-stdin.log");
  const overlay = writeFixture(
    join(root, "environment.yaml"),
    '{\n  "some-other-flag": true\n}\n',
  );
  const shim = (name: string, body: string) => {
    const path = join(bin, name);
    writeFileSync(
      path,
      `#!/bin/sh\necho "${name} $*" >> "${calls}"\n${body}\n`,
    );
    chmodSync(path, 0o755);
  };
  shim(
    "security",
    `if [ "$1" = find-generic-password ]; then case "$*" in *" -w") line=$(grep "^$3=" "${values}") || exit 44; printf '%s\\n' "\${line#*=}";; *) grep -qx "$3" "${present}";; esac; else cat >> "${securityStdin}"; fi`,
  );
  shim(
    "ssh",
    `case "$*" in *age-keygen*) echo age1hostpublickeyfortests;; *) cat >> "${sshStdin}";; esac`,
  );
  shim(
    "gh",
    `case "$*" in "auth status") exit 0;; "api user --jq .login") echo kore-judge;; esac`,
  );
  for (const opener of ["open", "xdg-open", "wslview", "explorer.exe"]) {
    shim(opener, "exit 0");
  }
  shim("rm", "exit 0");
  return {
    bin,
    home,
    cwd,
    pem,
    calls,
    securityStdin,
    present,
    values,
    sshStdin,
    overlay,
  };
}

export function runWizard(box: Sandbox, args: string[], input: string) {
  return spawnSync("bash", [WIZARD, ...args], {
    cwd: box.cwd,
    input,
    encoding: "utf8",
    env: {
      PATH: `${box.bin}:/usr/bin:/bin`,
      HOME: box.home,
      TERM: "dumb",
      KORE_LOCAL_OVERLAY: box.overlay,
    },
  });
}

export const read = (path: string) =>
  existsSync(path) ? readFileSync(path, "utf8") : "";

export const HOST = "agent@kore-agent-runner";
export const YES = "\ny\n";
export const VPS = "agent@kore-vps";

export const AGENT_NAMES = [
  "kore.writer.app-id",
  "kore.writer.installation-id",
  "kore.writer.private-key",
  "kore.reviewer.app-id",
  "kore.reviewer.installation-id",
  "kore.reviewer.private-key",
  "kore.orchestrator.app-id",
  "kore.orchestrator.installation-id",
  "kore.orchestrator.private-key",
  "kore.reader.app-id",
  "kore.reader.installation-id",
  "kore.reader.private-key",
];

export const JUDGE_NAMES = [
  "kore.judge.pat",
  "kore.judge.app-id",
  "kore.judge.installation-id",
  "kore.judge.private-key",
];

export const EVERY_ITEM: Record<string, string> = Object.fromEntries(
  [...AGENT_NAMES, ...JUDGE_NAMES].map((item, index) => [
    item,
    `SecretValue${index}`,
  ]),
);

export function stock(box: Sandbox, items: Record<string, string>): void {
  writeFileSync(
    box.values,
    Object.entries(items)
      .map(([item, value]) => `${item}=${value}`)
      .join("\n") + "\n",
  );
}

export function sentKeys(box: Sandbox): string[] {
  const sent: Record<string, string> = JSON.parse(read(box.sshStdin));
  return Object.keys(sent).sort();
}

export const sshCalls = (box: Sandbox): string[] =>
  read(box.calls)
    .split("\n")
    .filter((line) => line.startsWith("ssh "));
