import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "./node-test-shim.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const launcher = join(root, ".claude", "hooks", "harness.sh");

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "harness-launcher-"));
  const project = join(dir, "worktree");
  mkdirSync(join(project, "skills", "bin"), { recursive: true });
  return {
    dir,
    project,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

function run(project, args, env = {}) {
  const clean = { ...process.env };
  delete clean.KORE_HARNESS_BUNDLE;
  return spawnSync("sh", [launcher, ...args], {
    cwd: project,
    encoding: "utf8",
    env: { ...clean, CLAUDE_PROJECT_DIR: project, ...env },
  });
}

const echoBundle = "console.log(JSON.stringify(process.argv.slice(2)));\n";

test("the guard hook is blocked (exit 2) with a build hint when no bundle is present", () => {
  const s = sandbox();
  try {
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /npm ci --prefix tools\/harness/);
    assert.match(result.stderr, /mise run harness-build/);
  } finally {
    s.cleanup();
  }
});

test("the guard is blocked (exit 2) when the bundle crashes, whatever the crash exit code", () => {
  const s = sandbox();
  try {
    const bundle = join(s.project, "skills", "bin", "harness.mjs");
    for (const source of [
      "process.exit(1);\n",
      "process.exit(127);\n",
      "throw new Error('boom');\n",
      "this is not javascript (\n",
    ]) {
      writeFileSync(bundle, source);
      const result = run(s.project, ["hook", "guard"]);
      assert.equal(result.status, 2, source);
      assert.match(result.stderr, /guard/i);
    }
  } finally {
    s.cleanup();
  }
});

test("the guard keeps a deliberate block (exit 2) and an allow (exit 0) from the bundle", () => {
  const s = sandbox();
  try {
    const bundle = join(s.project, "skills", "bin", "harness.mjs");
    writeFileSync(bundle, "process.exit(2);\n");
    assert.equal(run(s.project, ["hook", "guard"]).status, 2);
    writeFileSync(bundle, "process.exit(0);\n");
    assert.equal(run(s.project, ["hook", "guard"]).status, 0);
  } finally {
    s.cleanup();
  }
});

test("a non-guard hook passes a crash exit code through unchanged", () => {
  const s = sandbox();
  try {
    writeFileSync(
      join(s.project, "skills", "bin", "harness.mjs"),
      "process.exit(7);\n",
    );
    assert.equal(run(s.project, ["hook", "context"]).status, 7);
  } finally {
    s.cleanup();
  }
});

test("the missing-bundle hint says the build runs in a terminal outside the session", () => {
  const s = sandbox();
  try {
    const result = run(s.project, ["hook", "guard"]);
    assert.match(
      result.stderr,
      /terminal outside (this|the) (Claude )?session/i,
    );
  } finally {
    s.cleanup();
  }
});

test("a non-guard hook reports the missing bundle without blocking the session", () => {
  const s = sandbox();
  try {
    for (const args of [
      ["hook", "feedback", "stop"],
      ["hook", "context"],
    ]) {
      const result = run(s.project, args);
      assert.equal(result.status, 1, args.join(" "));
      assert.match(result.stderr, /mise run harness-build/);
    }
  } finally {
    s.cleanup();
  }
});

test("the worktree bundle runs with every argument passed through", () => {
  const s = sandbox();
  try {
    writeFileSync(join(s.project, "skills", "bin", "harness.mjs"), echoBundle);
    const result = run(s.project, ["hook", "feedback", "post-edit"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [
      "hook",
      "feedback",
      "post-edit",
    ]);
  } finally {
    s.cleanup();
  }
});

test("KORE_HARNESS_BUNDLE wins over the worktree bundle", () => {
  const s = sandbox();
  try {
    writeFileSync(
      join(s.project, "skills", "bin", "harness.mjs"),
      "process.exit(9);\n",
    );
    const outside = join(s.dir, "readonly.mjs");
    writeFileSync(outside, echoBundle);
    chmodSync(outside, 0o444);
    const result = run(s.project, ["hook", "guard"], {
      KORE_HARNESS_BUNDLE: outside,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["hook", "guard"]);
  } finally {
    s.cleanup();
  }
});

test("a KORE_HARNESS_BUNDLE that points nowhere fails closed and never falls back to the worktree", () => {
  const s = sandbox();
  try {
    writeFileSync(join(s.project, "skills", "bin", "harness.mjs"), echoBundle);
    const result = run(s.project, ["hook", "guard"], {
      KORE_HARNESS_BUNDLE: join(s.dir, "missing.mjs"),
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /KORE_HARNESS_BUNDLE/);
    assert.equal(result.stdout, "");
  } finally {
    s.cleanup();
  }
});

const FULL_SECONDS = 1_000_000;
const NEWER_SECONDS = 2_000_000;
const named = (label) =>
  `console.log(JSON.stringify([${JSON.stringify(label)}, ...process.argv.slice(2)]));\n`;

function put(path, source, seconds) {
  writeFileSync(path, source);
  utimesSync(path, seconds, seconds);
  return path;
}

function place(project, name, source, seconds) {
  return put(join(project, "skills", "bin", name), source, seconds);
}

test("the guard runs the guard-only bundle beside the full one when it is not older", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), NEWER_SECONDS);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["guard", "hook", "guard"]);
  } finally {
    s.cleanup();
  }
});

test("the guard falls back to the full bundle when the guard-only bundle is missing", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["full", "hook", "guard"]);
  } finally {
    s.cleanup();
  }
});

test("the guard falls back to the full bundle when the guard-only bundle is older than the full one", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), NEWER_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), FULL_SECONDS);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["full", "hook", "guard"]);
  } finally {
    s.cleanup();
  }
});

test("a crashing guard-only bundle still blocks the call, and its message names that bundle", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", "process.exit(1);\n", NEWER_SECONDS);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /harness-guard\.mjs/);
  } finally {
    s.cleanup();
  }
});

test("KORE_HARNESS_BUNDLE selects the guard-only bundle from its own folder", () => {
  const s = sandbox();
  try {
    const elsewhere = join(s.dir, "elsewhere");
    mkdirSync(elsewhere);
    const full = put(
      join(elsewhere, "custom.mjs"),
      named("full"),
      FULL_SECONDS,
    );
    put(join(elsewhere, "harness-guard.mjs"), named("guard"), NEWER_SECONDS);
    const result = run(s.project, ["hook", "guard"], {
      KORE_HARNESS_BUNDLE: full,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["guard", "hook", "guard"]);
  } finally {
    s.cleanup();
  }
});

test("a hook other than guard never runs the guard-only bundle", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), NEWER_SECONDS);
    const result = run(s.project, ["hook", "context"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["full", "hook", "context"]);
  } finally {
    s.cleanup();
  }
});

test("hook guard with more arguments than the guard-only bundle takes runs the full bundle", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), NEWER_SECONDS);
    const result = run(s.project, ["hook", "guard", "--help"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [
      "full",
      "hook",
      "guard",
      "--help",
    ]);
  } finally {
    s.cleanup();
  }
});

test("with the hook server on, the guard call goes through the client to the full bundle", () => {
  const s = sandbox();
  try {
    mkdirSync(join(s.project, "infra", "environments", "local"), {
      recursive: true,
    });
    writeFileSync(
      join(s.project, "infra", "environments", "local", "environment.yaml"),
      '{\n  "hook-server": true\n}\n',
    );
    const full = place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), NEWER_SECONDS);
    place(s.project, "hook-client.mjs", named("client"), FULL_SECONDS);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [
      "client",
      full,
      "hook",
      "guard",
    ]);
  } finally {
    s.cleanup();
  }
});

const CACHE_FOLDER = join(".kore", "compile-cache");
const DENY = "process.stderr.write('denied\\n');\nprocess.exit(2);\n";

function garble(dir) {
  for (const name of readdirSync(dir, { recursive: true })) {
    const path = join(dir, name);
    if (statSync(path).isFile()) {
      writeFileSync(path, "garbage\n");
    }
  }
}

test("the guard-only bundle is compiled through a compile cache under the checkout's .kore folder", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), NEWER_SECONDS);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(s.project, CACHE_FOLDER)));
  } finally {
    s.cleanup();
  }
});

test("a hook other than guard leaves no compile cache behind", () => {
  const s = sandbox();
  try {
    place(s.project, "harness.mjs", named("full"), FULL_SECONDS);
    place(s.project, "harness-guard.mjs", named("guard"), NEWER_SECONDS);
    const result = run(s.project, ["hook", "context"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(join(s.project, ".kore")), false);
  } finally {
    s.cleanup();
  }
});

test("a cache folder that cannot be made leaves the guard's allow and block as they are", () => {
  const s = sandbox();
  try {
    writeFileSync(join(s.project, ".kore"), "");
    const bundle = join(s.project, "skills", "bin", "harness.mjs");
    writeFileSync(bundle, DENY);
    assert.equal(run(s.project, ["hook", "guard"]).status, 2);
    writeFileSync(bundle, echoBundle);
    const allowed = run(s.project, ["hook", "guard"]);
    assert.equal(allowed.status, 0, allowed.stderr);
    assert.deepEqual(JSON.parse(allowed.stdout), ["hook", "guard"]);
  } finally {
    s.cleanup();
  }
});

test("a corrupt compile cache still blocks a call the bundle denies", () => {
  const s = sandbox();
  try {
    const bundle = join(s.project, "skills", "bin", "harness.mjs");
    writeFileSync(bundle, DENY);
    assert.equal(run(s.project, ["hook", "guard"]).status, 2);
    const cache = join(s.project, CACHE_FOLDER);
    assert.ok(existsSync(cache), "the first run wrote the cache");
    garble(cache);
    const result = run(s.project, ["hook", "guard"]);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /denied/);
  } finally {
    s.cleanup();
  }
});

test("settings route every hook through the launcher, not the bundle path", () => {
  const settings = readFileSync(join(root, ".claude", "settings.json"), "utf8");
  assert.doesNotMatch(settings, /skills\/bin\/harness\.mjs/);
  assert.match(settings, /\.claude\/hooks\/harness\.sh\\" hook guard/);
});
