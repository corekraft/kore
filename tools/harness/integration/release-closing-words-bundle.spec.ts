import { execFileSync } from "node:child_process";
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
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const harnessRoot = resolve(here, "..");
const esbuild = resolve(harnessRoot, "node_modules/.bin/esbuild");
const proof = resolve(harnessRoot, "src/judge/release-proof.ts");
const entry = resolve(harnessRoot, "src/judge/release-closing-words-main.ts");

let temp = "";
let stubs = "";
let bundle = "";
let calls = "";

const GH_STUB = `#!/bin/sh
echo "$*" >> "${"__CALLS__"}"
case "$1" in
  pr) echo '[{"number":8507,"title":"chore(main): release 0.86.0","url":"https://github.com/corekraft/kore/pull/8507","body":"* closes #7361"}]' ;;
  api) echo '{"body":"* refs #7361"}' ;;
esac
`;

beforeAll(() => {
  temp = mkdtempSync(join(tmpdir(), "closing-words-bundle-"));
  stubs = join(temp, "stubs");
  calls = join(temp, "gh-calls.log");
  mkdirSync(stubs);
  writeFileSync(join(stubs, "gh"), GH_STUB.replace("__CALLS__", calls));
  chmodSync(join(stubs, "gh"), 0o755);

  const fixture = join(temp, "judge-entry.ts");
  writeFileSync(
    fixture,
    `import { proveRelease } from ${JSON.stringify(proof)};\nconsole.log(typeof proveRelease);\n`,
  );
  bundle = join(temp, "harness.mjs");
  execFileSync(
    esbuild,
    [
      fixture,
      "--bundle",
      "--platform=node",
      "--format=esm",
      "--target=node26",
      "--legal-comments=none",
      `--outfile=${bundle}`,
      "--log-level=error",
    ],
    { cwd: harnessRoot },
  );
});

afterAll(() => rmSync(temp, { recursive: true, force: true }));

function runWithStubGh(file: string): string {
  rmSync(calls, { force: true });
  return execFileSync(process.execPath, [file], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${stubs}:${process.env.PATH ?? ""}`,
      GITHUB_REPOSITORY: "corekraft/kore",
    },
  });
}

describe("the closing-words step in a bundle", () => {
  it("runs no closing-words step when a bundle imports the release proof", () => {
    const stdout = runWithStubGh(bundle);

    expect(stdout).toBe("function\n");
    expect(existsSync(calls)).toBe(false);
  });
});

describe("the closing-words entry the mise task runs", () => {
  it("removes the closing words from the open release pull request through gh", () => {
    const stdout = runWithStubGh(entry);

    expect(stdout).toBe(
      "Removed the closing words from 1 release pull request(s).\n",
    );
    expect(readFileSync(calls, "utf8")).toContain(
      "api --method PATCH repos/corekraft/kore/pulls/8507 -f body=* refs #7361",
    );
  });
});
