import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const ghStub = [
  "#!/usr/bin/env bash",
  'echo "$*" >> "$STUB_LOG"',
  'if [[ -n "${GH_FAIL_ON:-}" && "$*" == *"$GH_FAIL_ON"* && ! -e "$STUB_DIR/failed-once" ]]; then',
  '  touch "$STUB_DIR/failed-once"',
  '  echo "gh: simulated failure" >&2',
  "  exit 1",
  "fi",
  'case "$1 $2" in',
  '  "repo view")',
  '    if [[ -e "$STUB_DIR/repo" ]]; then echo \'{"name":"example-app-images"}\'; exit 0; fi',
  "    exit 1",
  "    ;;",
  '  "repo create")',
  '    touch "$STUB_DIR/repo"',
  "    exit 0",
  "    ;;",
  '  "run list")',
  '    n=$(( $(cat "$STUB_DIR/runs" 2>/dev/null || echo 0) + 1 ))',
  '    echo "$n" > "$STUB_DIR/runs"',
  '    conclusion="$(sed -n "${n}p" "$STUB_DIR/conclusions")"',
  '    echo "$conclusion" > "$STUB_DIR/run-$n"',
  '    printf \'[{"databaseId":%s,"status":"completed","conclusion":"%s","url":"https://github.com/corekraft/example-app-images/actions/runs/%s"}]\\n\' "$n" "$conclusion" "$n"',
  "    exit 0",
  "    ;;",
  '  "run view")',
  '    if [[ "$*" == *--log-failed* ]]; then echo "${GH_FAILED_LOG:-the head commit has no Safety-pattern trailer}"; exit 0; fi',
  '    conclusion="$(cat "$STUB_DIR/run-$3")"',
  '    if [[ "$conclusion" == "success" ]]; then',
  '      steps=\'[{"name":"Evaluate each image; a failing eval stops the run before any signature","conclusion":"success"},{"name":"Sign each image digest, keylessly","conclusion":"success"}]\'',
  "    else",
  '      steps=\'[{"name":"Evaluate each image; a failing eval stops the run before any signature","conclusion":"failure"},{"name":"Sign each image digest, keylessly","conclusion":"skipped"}]\'',
  "    fi",
  '    printf \'{"conclusion":"%s","jobs":[{"name":"app-images / sign","conclusion":"%s","steps":%s},{"name":"verify","conclusion":"%s","steps":[]}]}\\n\' "$conclusion" "$conclusion" "$steps" "${GH_VERIFY_CONCLUSION:-success}"',
  "    exit 0",
  "    ;;",
  "esac",
  "exit 1",
];

export const passingJobs = {
  "build-image": "success",
  "build-jib": "failure",
  sign: "skipped",
};

export function stepScript(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`      - name: ${name}`);
  if (start < 0) {
    throw new Error(`the workflow has no step named "${name}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("      - name:"),
  );
  const end = next < 0 ? lines.length : next;
  const run = lines.findIndex(
    (line, index) => index > start && index < end && line === "        run: |",
  );
  if (run < 0) {
    throw new Error(`the step "${name}" has no run script`);
  }
  const runLines: string[] = [];
  for (const line of lines.slice(run + 1, end)) {
    if (line !== "" && !line.startsWith("          ")) {
      break;
    }
    runLines.push(line.slice(10));
  }
  return runLines.join("\n");
}

export function pushStaleBuildOnly(remote: string): string {
  const tree = bareGit(remote, "rev-parse", "refs/heads/main^{tree}").trim();
  const parent = bareGit(remote, "rev-parse", "refs/heads/main").trim();
  const stale = bareGit(
    remote,
    "commit-tree",
    tree,
    "-p",
    parent,
    "-m",
    "stale",
  ).trim();
  bareGit(remote, "update-ref", "refs/heads/build-only", stale);
  return stale;
}

export function bareGit(remote: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=outside",
      "-c",
      "user.email=outside@kore.internal",
      "--git-dir",
      remote,
      ...args,
    ],
    { encoding: "utf8", env: cleanGitEnv() },
  );
}

export const buildOnlyRunUrl =
  "https://github.com/corekraft/example-app-images/actions/runs/42";

export function writeRunFiles(
  dir: string,
  conclusions: Readonly<Record<string, string>>,
): void {
  writeFileSync(
    join(dir, "run-list.json"),
    `[{"databaseId":42,"status":"completed","conclusion":"failure","url":"${buildOnlyRunUrl}"}]\n`,
  );
  const jobs = Object.entries(conclusions).map(([name, conclusion]) => ({
    name: `app-images / ${name}`,
    conclusion,
  }));
  writeFileSync(join(dir, "run-jobs.json"), JSON.stringify({ jobs }));
}

export const buildOnlyGhStub = [
  "#!/usr/bin/env bash",
  'echo "$*" >> "$STUB_LOG"',
  'case "$1" in',
  "  repo)",
  '    if [[ -e "$STUB_DIR/visibility" ]]; then cat "$STUB_DIR/visibility"; exit 0; fi',
  '    echo "gh: Could not resolve to a Repository" >&2',
  "    exit 1",
  "    ;;",
  "  api)",
  '    cat "$STUB_DIR/workflow"',
  "    exit 0",
  "    ;;",
  "  run)",
  '    if [[ "$2" == list ]]; then cat "$STUB_DIR/run-list.json"; exit 0; fi',
  '    if [[ "$2" == download ]]; then cp -R "$STUB_DIR/artifact/." "${@: -1}" 2>/dev/null || { echo "no valid artifacts found to download" >&2; exit 1; }; exit 0; fi',
  '    cat "$STUB_DIR/run-jobs.json"',
  "    exit 0",
  "    ;;",
  "esac",
  "exit 1",
];

export const craneStub = [
  "#!/usr/bin/env bash",
  'echo "$*" >> "$STUB_LOG"',
  'if [[ -n "${CRANE_OUTPUT:-}" ]]; then echo "$CRANE_OUTPUT"; exit 0; fi',
  'echo "sha256:$(sha256sum "$3" | cut -d" " -f1)"',
];

export const passingWorkflow = [
  "name: app-images",
  "jobs:",
  "  build-jib:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: echo build",
  "  sign:",
  "    needs: build-jib",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: echo sign",
  "",
].join("\n");

function writeStub(bin: string, name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

export function writeStubs(bin: string): void {
  writeStub(bin, "gh", buildOnlyGhStub);
  writeStub(bin, "crane", craneStub);
}

export function seedPassingRun(remote: string, dir: string): void {
  pushOutsideCommit(remote, join(dir, "seed"));
  writeRunFiles(dir, passingJobs);
}

export function writeArtifact(dir: string): void {
  mkdirSync(join(dir, "artifact"));
  writeFileSync(join(dir, "artifact", "app.tar"), "app image\n");
  writeFileSync(join(dir, "artifact", "web.tar"), "web image\n");
}

function sha256Of(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function artifactDigests(dir: string): string[] {
  return readdirSync(join(dir, "artifact"))
    .filter((name) => name.endsWith(".tar"))
    .sort()
    .map((name) => `${name} sha256:${sha256Of(join(dir, "artifact", name))}`);
}

export function digestsIn(stdout: string): string[] {
  return stdout.split("\n").filter((line) => line.includes(" sha256:"));
}

export function cleanGitEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

export function pushOutsideCommit(remote: string, other: string): void {
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-C",
        other,
        "-c",
        "user.name=outside",
        "-c",
        "user.email=outside@kore.internal",
        ...args,
      ],
      { encoding: "utf8", env: cleanGitEnv() },
    );
  execFileSync("git", ["clone", "--quiet", remote, other], {
    encoding: "utf8",
    env: cleanGitEnv(),
  });
  writeFileSync(`${other}/NOTES.md`, "a note\n");
  git("add", "NOTES.md");
  git("commit", "-q", "-m", "docs: add a note from outside the proof");
  git("push", "-q", "origin", "HEAD:main");
}

export function recorder(name: string): string[] {
  return ["#!/usr/bin/env bash", `echo "${name} $*" >> "$STUB_LOG"`, "exit 1"];
}

export const koreStub = [
  "#!/usr/bin/env bash",
  'if [[ "$1" == "app-images" ]]; then echo \'{"version":"1.2.3"}\'; exit 0; fi',
  "if git -C \"$2\" log -1 --format=%B | grep -q '^Safety-pattern: '; then echo '{\"failures\":[]}'; exit 0; fi",
  'echo \'{"failures":["the registry could not be read"]}\'',
  "exit 1",
];

const realGit = execFileSync("which", ["git"], {
  encoding: "utf8",
  env: cleanGitEnv(),
}).trim();

export const gitStub = [
  "#!/usr/bin/env bash",
  'echo "$*" >> "$STUB_GIT_LOG"',
  'if [[ -n "${STUB_GIT_FAIL_ON:-}" && "$*" == *"$STUB_GIT_FAIL_ON"* ]]; then',
  '  echo "fatal: the remote cannot be read" >&2',
  "  exit 128",
  "fi",
  `exec ${realGit} "$@"`,
];
