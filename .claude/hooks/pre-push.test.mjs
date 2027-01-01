import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "./node-test-shim.mjs";

const hook = fileURLToPath(
  new URL("../../tools/kore/.husky/pre-push", import.meta.url),
);
const pinned = fileURLToPath(
  new URL("../../tools/kore/.husky/pinned.sh", import.meta.url),
);
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

function script(path, body) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

function repo({ bundle = true, withMise = true, fail = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "pre-push-"));
  const opts = { cwd: root, env: cleanEnv, encoding: "utf8" };
  spawnSync("git", ["init", "-q"], opts);
  mkdirSync(join(root, "tools/kore/.husky"), { recursive: true });
  copyFileSync(hook, join(root, "tools/kore/.husky/pre-push"));
  copyFileSync(pinned, join(root, "tools/kore/.husky/pinned.sh"));
  if (bundle) {
    mkdirSync(join(root, "skills/bin"), { recursive: true });
    writeFileSync(join(root, "skills/bin/harness.mjs"), "// built\n");
  }
  const bin = join(root, "bin");
  const log = join(root, "calls.log");
  script(
    join(bin, "node"),
    `echo "node $*" >> "${log}"
${
  fail
    ? `echo "The branch conflicts with origin/main in notes/a.txt. Run \\\`git merge origin/main\\\`, fix the conflicts in those files, commit and push, then rerun \\\`harness pr quick-checks\\\`." >&2
exit 1`
    : "exit 0"
}`,
  );
  if (withMise) {
    script(
      join(bin, "mise"),
      `echo "mise $*" >> "${log}"
[ "$1" = exec ] && [ "$2" = -- ] || exit 2
shift 2
exec "$@"`,
    );
  }
  const path = withMise ? `${bin}:${process.env.PATH}` : `${bin}:/usr/bin:/bin`;
  return {
    root,
    run: (input = "") =>
      spawnSync("sh", [join(root, "tools/kore/.husky/pre-push")], {
        cwd: root,
        env: { ...cleanEnv, PATH: path },
        encoding: "utf8",
        input,
      }),
    calls: () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("the pre-push hook is executable", () => {
  assert.notEqual(statSync(hook).mode & 0o111, 0);
});

test("the pre-push hook calls pr quick-checks through the pinned toolchain before git pushes", () => {
  const r = repo();
  try {
    const result = r.run();
    assert.equal(result.status, 0, result.stderr);
    const bundle = join(r.root, "skills/bin/harness.mjs");
    assert.equal(
      r.calls(),
      `mise exec -- node ${bundle} pr quick-checks\nnode ${bundle} pr quick-checks\n`,
    );
  } finally {
    r.cleanup();
  }
});

test("the pre-push hook checks the branch an explicit refspec pushes, not the current branch", () => {
  const r = repo();
  try {
    const result = r.run(
      "refs/heads/other-branch 1111111111111111111111111111111111111111 refs/heads/other-branch 2222222222222222222222222222222222222222\n",
    );
    assert.equal(result.status, 0, result.stderr);
    const bundle = join(r.root, "skills/bin/harness.mjs");
    assert.equal(
      r.calls(),
      `mise exec -- node ${bundle} pr quick-checks --head other-branch\nnode ${bundle} pr quick-checks --head other-branch\n`,
    );
  } finally {
    r.cleanup();
  }
});

test("the pre-push hook checks the current branch when git push origin HEAD:<branch> names HEAD as the local ref", () => {
  const r = repo();
  try {
    spawnSync("git", ["symbolic-ref", "HEAD", "refs/heads/quick-checks-push"], {
      cwd: r.root,
      env: cleanEnv,
      encoding: "utf8",
    });
    const result = r.run(
      "HEAD 1111111111111111111111111111111111111111 refs/heads/quick-checks-push 2222222222222222222222222222222222222222\n",
    );
    assert.equal(result.status, 0, result.stderr);
    const bundle = join(r.root, "skills/bin/harness.mjs");
    assert.equal(
      r.calls(),
      `mise exec -- node ${bundle} pr quick-checks --head quick-checks-push\nnode ${bundle} pr quick-checks --head quick-checks-push\n`,
    );
  } finally {
    r.cleanup();
  }
});

test("the pre-push hook refuses a HEAD push from a detached HEAD and names the branch to check out", () => {
  const r = repo();
  try {
    writeFileSync(
      join(r.root, ".git/HEAD"),
      "1111111111111111111111111111111111111111\n",
    );
    const result = r.run(
      "HEAD 1111111111111111111111111111111111111111 refs/heads/quick-checks-push 2222222222222222222222222222222222222222\n",
    );
    assert.equal(result.status, 1);
    assert.equal(
      result.stderr,
      "pre-push: HEAD is detached, so the quick checks cannot name the branch it pushes. Check out the branch, then push again\n",
    );
    assert.equal(r.calls(), "");
  } finally {
    r.cleanup();
  }
});

test("the pre-push hook checks every pushed branch and skips tags and deletions", () => {
  const r = repo();
  try {
    const result = r.run(
      [
        "refs/heads/main 1111111111111111111111111111111111111111 refs/heads/main 2222222222222222222222222222222222222222",
        "refs/heads/feature 3333333333333333333333333333333333333333 refs/heads/feature 4444444444444444444444444444444444444444",
        "refs/tags/v1 5555555555555555555555555555555555555555 refs/tags/v1 0000000000000000000000000000000000000000",
        "refs/heads/gone 0000000000000000000000000000000000000000 refs/heads/gone 6666666666666666666666666666666666666666",
      ].join("\n") + "\n",
    );
    assert.equal(result.status, 0, result.stderr);
    const bundle = join(r.root, "skills/bin/harness.mjs");
    assert.equal(
      r.calls(),
      `mise exec -- node ${bundle} pr quick-checks --head main\nnode ${bundle} pr quick-checks --head main\nmise exec -- node ${bundle} pr quick-checks --head feature\nnode ${bundle} pr quick-checks --head feature\n`,
    );
  } finally {
    r.cleanup();
  }
});

test("a failed quick check refuses the push and prints its repair", () => {
  const r = repo({ fail: true });
  try {
    const result = r.run();
    assert.equal(result.status, 1);
    assert.equal(
      result.stderr,
      "The branch conflicts with origin/main in notes/a.txt. Run `git merge origin/main`, fix the conflicts in those files, commit and push, then rerun `harness pr quick-checks`.\n",
    );
    assert.match(r.calls(), /pr quick-checks/);
  } finally {
    r.cleanup();
  }
});

test("a missing harness bundle refuses the push before git pushes and names the build", () => {
  const r = repo({ bundle: false });
  try {
    const result = r.run();
    assert.equal(result.status, 1);
    assert.equal(
      result.stderr,
      "pre-push: the harness bundle is missing at skills/bin/harness.mjs; run 'npm ci --prefix tools/harness && mise run harness-build' in a terminal outside the session, then push again\n",
    );
    assert.equal(r.calls(), "");
  } finally {
    r.cleanup();
  }
});

test("a missing mise blocks the push with one actionable line and runs nothing", () => {
  const r = repo({ withMise: false });
  try {
    const result = r.run();
    assert.notEqual(result.status, 0);
    assert.equal(
      result.stderr,
      "git hook: mise is not installed; install it from https://mise.jdx.dev and run 'mise install'\n",
    );
    assert.equal(r.calls(), "");
  } finally {
    r.cleanup();
  }
});
