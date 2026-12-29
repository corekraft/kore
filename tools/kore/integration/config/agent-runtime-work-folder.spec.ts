import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const IMAGE = fileURLToPath(new URL("../../../../apps/agent-runtime/image/", import.meta.url));
const FAKE_HC = `#!/bin/sh
echo "$*" >> "$HC_LOG"
if [ "$1" = get ]; then
  printf '%s' '{"error":{"hint":"see \`hc ls --all\`","kind":"not_found","message":"no terminal \\"'"$2"'\\""}}' >&2
  exit 3
fi
exit 0
`;

let root: string;
let bin: string;
let home: string;
let relayFolder: string;
let log: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "work-folder-"));
  bin = join(root, "bin");
  home = join(root, "home");
  relayFolder = join(root, "relay");
  log = join(root, "hc.log");
  mkdirSync(bin);
  mkdirSync(home);
  mkdirSync(relayFolder);
  writeFileSync(join(bin, "hc"), FAKE_HC, { mode: 0o755 });
  for (const name of copiedFiles()) {
    copyFileSync(join(IMAGE, name), join(relayFolder, name));
  }
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function copiedFiles(): string[] {
  const dockerfile = readFileSync(join(IMAGE, "Dockerfile"), "utf8");
  const copied = dockerfile.match(/^COPY (.+) \/usr\/local\/lib\/kore\/$/m)?.[1] ?? "";
  return copied.split(" ").filter((name) => name !== "");
}

function runRelay(script: string, userHome: string) {
  return spawnSync("python3", ["-B", "-c", script], {
    cwd: relayFolder,
    encoding: "utf8",
    timeout: 20000,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: userHome, HC_LOG: log },
  });
}

function hcRuns(): string[] {
  if (!existsSync(log)) {
    return [];
  }
  return readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("run "));
}

test("terminal main starts in the work folder under HOME, and another terminal starts with no folder", () => {
  const run = runRelay(
    [
      "import json, relay",
      "h = relay.Relay.__new__(relay.Relay)",
      'print(json.dumps({"main": h.ensure("main"), "proof": h.ensure("proof")}))',
    ].join("\n"),
    home,
  );

  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout)).toEqual({ main: null, proof: null });
  const work = join(realpathSync(home), "work");
  expect(hcRuns()).toEqual([
    `run --bg --no-parent --no-notify --name main --cwd ${work} -- bash`,
    "run --bg --no-parent --no-notify --name proof -- bash",
  ]);
  expect(existsSync(work)).toBe(true);
});

test("refuses terminal main with its cause, and starts no terminal, when the work folder cannot be made", () => {
  const blocked = join(root, "not-a-folder");
  writeFileSync(blocked, "");
  const run = runRelay(
    [
      "import json, relay",
      "h = relay.Relay.__new__(relay.Relay)",
      "try:",
      '    print(json.dumps({"answer": h.ensure("main")}))',
      "except relay.WorkFolderError as refused:",
      '    print(json.dumps({"refused": str(refused)}))',
    ].join("\n"),
    blocked,
  );

  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
  const answer = JSON.parse(run.stdout);
  expect(answer.refused).toContain("Not a directory");
  expect(answer.refused).toContain("Remove the file in its place");
  expect(hcRuns()).toEqual([]);
});
