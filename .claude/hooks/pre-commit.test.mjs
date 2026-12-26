import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "./node-test-shim.mjs";
import { fileURLToPath } from "node:url";

const hook = fileURLToPath(
  new URL("../../tools/kore/.husky/pre-commit", import.meta.url),
);

const helper = fileURLToPath(
  new URL("../../tools/kore/.husky/pinned.sh", import.meta.url),
);

const testLock = fileURLToPath(
  new URL("../../tools/kore/.husky/test-lock.mjs", import.meta.url),
);

const testSlots = fileURLToPath(
  new URL("../../tools/kore/.husky/test-slots.mjs", import.meta.url),
);

const testWorkers = fileURLToPath(
  new URL("../../tools/kore/.husky/test-workers.mjs", import.meta.url),
);

const related = fileURLToPath(
  new URL("../../tools/kore/.husky/related-tests.mjs", import.meta.url),
);

const relatedFlag = fileURLToPath(
  new URL("../../tools/kore/.husky/related-tests-flag.mjs", import.meta.url),
);

const typeAwareFlag = fileURLToPath(
  new URL("../../tools/kore/.husky/type-aware-lint-flag.mjs", import.meta.url),
);

const relatedInCiOn = {
  "infra/environments/local/environment.yaml":
    '{"features":{"related-tests-in-ci":true}}\n',
};

const sastStaged = fileURLToPath(
  new URL("../../tools/kore/.husky/sast-staged.mjs", import.meta.url),
);

const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

function script(path, body) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

function commit(
  files,
  failing = [],
  {
    withMise = true,
    seed = {},
    gitCrash = false,
    rerun,
    deleting = [],
    workers,
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "pre-commit-"));
  try {
    const opts = { cwd: root, env: cleanEnv, encoding: "utf8" };
    spawnSync("git", ["init", "-q"], opts);
    writeFileSync(
      join(root, ".git/info/exclude"),
      "hook.sh\nbin\ncalls.log*\n.kore\ntools/kore/node_modules\ntools/kore/.husky\n",
    );
    mkdirSync(join(root, "tools/kore/.husky"), { recursive: true });
    mkdirSync(join(root, "tools/harness"), { recursive: true });
    copyFileSync(hook, join(root, "hook.sh"));
    copyFileSync(helper, join(root, "tools/kore/.husky/pinned.sh"));
    copyFileSync(related, join(root, "tools/kore/.husky/related-tests.mjs"));
    copyFileSync(testLock, join(root, "tools/kore/.husky/test-lock.mjs"));
    copyFileSync(testSlots, join(root, "tools/kore/.husky/test-slots.mjs"));
    copyFileSync(testWorkers, join(root, "tools/kore/.husky/test-workers.mjs"));
    copyFileSync(sastStaged, join(root, "tools/kore/.husky/sast-staged.mjs"));
    copyFileSync(
      relatedFlag,
      join(root, "tools/kore/.husky/related-tests-flag.mjs"),
    );
    copyFileSync(
      typeAwareFlag,
      join(root, "tools/kore/.husky/type-aware-lint-flag.mjs"),
    );
    mkdirSync(join(root, "infra/environments/local"), { recursive: true });
    writeFileSync(
      join(root, "infra/environments/local/environment.yaml"),
      '{"features":{"related-tests-in-ci":false}}\n',
    );
    for (const [path, content] of Object.entries(seed)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    const log = join(root, "calls.log");
    const bin = join(root, "bin");
    script(
      join(root, "tools/kore/node_modules/.bin/lint-staged"),
      `echo "lint-staged" >> "${log}"`,
    );
    script(
      join(bin, "node"),
      `echo "node $*" >> "${log}"\ncase "$1" in *related-tests.mjs|*related-tests-flag.mjs|*test-lock.mjs|*sast-staged.mjs) exec "${process.execPath}" "$@";; esac\ncase " ${failing.join(" ")} " in *" node "*) exit 1;; esac\ncase " $* " in *" hook workflow-permissions "*) case " ${failing.join(" ")} " in *" node:workflow-permissions "*) exit 1;; esac;; esac`,
    );
    if (withMise) {
      script(
        join(bin, "mise"),
        `echo "mise $*" >> "${log}"\nif [ "$1" = run ]; then case " ${failing.join(" ")} " in *" $2 "*) exit 1;; esac; exit 0; fi\n[ "$1" = exec ] && [ "$2" = -- ] || exit 2\nshift 2\nexec "$@"`,
      );
    }
    script(
      join(bin, "semgrep"),
      `echo "semgrep $*" >> "${log}"\ncase "$1" in --version) case " ${failing.join(" ")} " in *" semgrep:version "*) exit 1;; esac; exit 0;; esac\ncase " ${failing.join(" ")} " in *" semgrep "*) exit 1;; esac`,
    );
    script(
      join(bin, "npm"),
      `echo "$*" >> "${log}"\necho "$(basename "$PWD") $*" >> "${log}.npm"\ncase " $* " in *" test:unit "*) echo "\${KORE_TEST_WORKERS-unset}" >> "${log}.workers";; esac\ncase " ${failing.join(" ")} " in *" $2 "*|*" $(basename "$PWD"):$2 "*) exit 1;; esac`,
    );
    if (gitCrash) {
      const realGit = spawnSync("which", ["git"], {
        encoding: "utf8",
      }).stdout.trim();
      script(
        join(bin, "git"),
        `case "$1" in write-tree) echo "fatal: simulated crash" >&2; exit 128;; esac\nexec "${realGit}" "$@"`,
      );
    }
    if (deleting.length > 0) {
      for (const file of deleting) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), "deleted\n");
      }
      spawnSync("git", ["add", "--", ...deleting], opts);
      spawnSync(
        "git",
        ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "seed"],
        opts,
      );
      spawnSync("git", ["rm", "-q", "--", ...deleting], opts);
    }
    for (const file of files) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), "x\n");
    }
    spawnSync("git", ["add", "-A", "--", ...files], opts);
    const hookEnv = {
      ...cleanEnv,
      KORE_HOST_ROOT: root,
      PATH: withMise ? `${bin}:${process.env.PATH}` : `${bin}:/usr/bin:/bin`,
    };
    delete hookEnv.KORE_TEST_WORKERS;
    if (workers !== undefined) {
      hookEnv.KORE_TEST_WORKERS = workers;
    }
    let result = spawnSync("sh", ["-e", join(root, "hook.sh")], {
      ...opts,
      env: hookEnv,
    });
    if (rerun !== undefined) {
      rmSync(log, { force: true });
      rmSync(`${log}.npm`, { force: true });
      for (const file of rerun.stage ?? []) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), "y\n");
        spawnSync("git", ["add", "--", file], opts);
      }
      result = spawnSync("sh", ["-e", join(root, "hook.sh")], {
        ...opts,
        env: hookEnv,
      });
    }
    let calls = "";
    try {
      calls = readFileSync(log, "utf8");
    } catch {}
    let npmCalls = "";
    try {
      npmCalls = readFileSync(`${log}.npm`, "utf8");
    } catch {}
    let unitWorkers = "";
    try {
      unitWorkers = readFileSync(`${log}.workers`, "utf8");
    } catch {}
    return {
      status: result.status,
      stderr: result.stderr,
      calls,
      npmCalls,
      unitWorkers,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("every tool the hook runs goes through the pinned toolchain", () => {
  const result = commit([".claude/hooks/a.mjs", "tools/kore/src/a.ts"]);
  assert.equal(result.status, 0);
  const lines = result.calls.split("\n").filter(Boolean);
  const tools = lines.filter((l) => !l.startsWith("mise "));
  assert.deepEqual(
    tools.map((l) => l.split(" ")[0]),
    [
      "lint-staged",
      "node",
      "semgrep",
      "semgrep",
      "run",
      "node",
      "node",
      "node",
      "run",
    ],
  );
  assert.equal(lines.length, 19);
  for (const [i, l] of lines.entries()) {
    if (l.startsWith("mise ") || lines[i - 1]?.includes("test-lock.mjs"))
      continue;
    assert.match(lines[i - 1] ?? "", /^mise exec -- /);
  }
});

test("a missing mise blocks the commit with one actionable line and runs nothing", () => {
  const result = commit(["tools/kore/src/a.ts"], [], { withMise: false });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /^git hook: mise is not installed; .+\n$/);
  assert.equal(result.calls, "");
});

test("staging one kore source file runs only the tests related to it, with a small worker pool", () => {
  const result = commit(["tools/kore/src/a.ts"]);
  assert.equal(result.status, 0);
  assert.match(result.calls, /run check/);
  assert.match(
    result.npmCalls,
    /^kore run test:related --silent -- src\/a\.ts$/m,
  );
  assert.doesNotMatch(result.calls, /test:unit/);
});

for (const file of [
  "tools/kore/package.json",
  "tools/kore/package-lock.json",
  "tools/kore/tsconfig.json",
  "tools/kore/vitest.config.ts",
  "tools/kore/src/test-setup-support.ts",
]) {
  test(`staging ${file} runs the typecheck and the full kore unit suite`, () => {
    const result = commit([file]);
    assert.equal(result.status, 0);
    assert.match(result.calls, /run check/);
    assert.match(result.npmCalls, /^kore run test:unit/m);
    assert.doesNotMatch(result.calls, /test:related/);
  });
}

test("the full kore unit suite runs with four workers when KORE_TEST_WORKERS is unset", () => {
  const result = commit(["tools/kore/package.json"]);
  assert.equal(result.status, 0);
  assert.equal(result.unitWorkers, "4\n");
});

test("the full kore unit suite keeps the KORE_TEST_WORKERS value that is already set", () => {
  const result = commit(["tools/kore/package.json"], [], { workers: "6" });
  assert.equal(result.status, 0);
  assert.equal(result.unitWorkers, "6\n");
});

test("the harness unit suite gets no KORE_TEST_WORKERS when it is unset", () => {
  const result = commit(["tools/harness/package.json"]);
  assert.equal(result.status, 0);
  assert.equal(result.unitWorkers, "unset\n");
});

test("staging an infra file runs the specs that name its directory and the tree-wide specs", () => {
  const result = commit(["infra/charts/c/values.yaml"], [], {
    seed: {
      "tools/kore/src/a/charts.spec.ts": 'join(root, "infra/charts/c")',
      "tools/kore/src/a/catalog.spec.ts": 'join(root, "infra/catalog")',
      "tools/kore/src/a/tree.spec.ts": 'join(root, "infra")',
      "tools/kore/src/a/cluster.live.spec.ts": 'join(root, "infra/charts")',
    },
  });
  assert.equal(result.status, 0);
  assert.match(result.calls, /run check/);
  const line = result.npmCalls.match(/^kore run test:related .*$/m)?.[0] ?? "";
  assert.match(line, /src\/a\/charts\.spec\.ts/);
  assert.match(line, /src\/a\/tree\.spec\.ts/);
  assert.doesNotMatch(line, /catalog\.spec|cluster\.live/);
  assert.doesNotMatch(result.calls, /test:unit/);
});

test("staging an apps file runs the specs that name apps/", () => {
  const result = commit(["apps/reference/Dockerfile"], [], {
    seed: {
      "tools/kore/src/a/ref.spec.ts": 'join(root, "apps/reference")',
      "tools/kore/src/a/charts.spec.ts": 'join(root, "infra/charts")',
    },
  });
  assert.equal(result.status, 0);
  const line = result.npmCalls.match(/^kore run test:related .*$/m)?.[0] ?? "";
  assert.match(line, /src\/a\/ref\.spec\.ts/);
  assert.doesNotMatch(line, /charts\.spec/);
});

test("with related-tests-in-ci on, a staged kore source file typechecks and starts no related unit test", () => {
  const result = commit(["tools/kore/src/a.ts"], [], { seed: relatedInCiOn });
  assert.equal(result.status, 0);
  assert.match(result.npmCalls, /^kore run check --silent$/m);
  assert.doesNotMatch(result.calls, /test-lock\.mjs/);
  assert.doesNotMatch(result.npmCalls, /test:(related|unit)/);
});

test("with related-tests-in-ci on, a staged spec starts no related unit test, since CI check runs it", () => {
  const result = commit(["tools/kore/src/a.spec.ts"], [], {
    seed: relatedInCiOn,
  });
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.npmCalls, /test:(related|unit)/);
});

test("with related-tests-in-ci on, a commit that deletes a kore source file still runs its related unit tests, since CI check sees no deletions", () => {
  const result = commit([], [], {
    seed: relatedInCiOn,
    deleting: ["tools/kore/src/a.ts"],
  });
  assert.equal(result.status, 0);
  assert.match(
    result.npmCalls,
    /^kore run test:related --silent -- src\/a\.ts$/m,
  );
});

test("with related-tests-in-ci on, a staged package config still runs the full kore unit suite", () => {
  const result = commit(["tools/kore/package.json"], [], {
    seed: relatedInCiOn,
  });
  assert.equal(result.status, 0);
  assert.match(result.npmCalls, /^kore run test:unit --silent$/m);
});

test("with related-tests-in-ci on, a staged harness source file typechecks harness and starts no related harness test", () => {
  const result = commit(["tools/harness/src/a.ts"], [], {
    seed: relatedInCiOn,
  });
  assert.equal(result.status, 0);
  assert.match(result.npmCalls, /^harness run check --silent$/m);
  assert.doesNotMatch(result.npmCalls, /test:(related|unit)/);
});

test("with related-tests-in-ci off, a staged kore source file still runs its related tests", () => {
  const result = commit(["tools/kore/src/a.ts"]);
  assert.equal(result.status, 0);
  assert.match(
    result.npmCalls,
    /^kore run test:related --silent -- src\/a\.ts$/m,
  );
});

test("an unreadable local overlay warns, then runs the related tests as the hook did before the flag", () => {
  const result = commit(["tools/kore/src/a.ts"], [], {
    seed: { "infra/environments/local/environment.yaml": "{ not json\n" },
  });
  assert.equal(result.status, 0);
  assert.match(
    result.stderr,
    /'related-tests-in-ci' flag could not be read, so the related unit tests run here/,
  );
  assert.match(
    result.npmCalls,
    /^kore run test:related --silent -- src\/a\.ts$/m,
  );
});

test("an infra file no spec reads still typechecks but runs no tests", () => {
  const result = commit(["infra/policies/p.rego"], [], {
    seed: { "tools/kore/src/a/charts.spec.ts": 'join(root, "infra/charts")' },
  });
  assert.equal(result.status, 0);
  assert.match(result.calls, /run check/);
  assert.doesNotMatch(result.calls, /test:(related|unit)/);
});

for (const file of ["README.md", "docs/index.md", "infra/plans/1.md"]) {
  test(`staging only ${file} runs neither the typecheck nor the unit tests`, () => {
    const result = commit([file]);
    assert.equal(result.status, 0);
    assert.doesNotMatch(result.calls, /npm|node /);
  });
}

test("a failing typecheck blocks the commit with one actionable line and skips the tests", () => {
  const result = commit(["tools/kore/src/a.ts"], ["check"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /^pre-commit: typecheck failed; run .+\n$/);
  assert.doesNotMatch(result.calls, /test:unit/);
});

test("a failing related test blocks the commit with one actionable line", () => {
  const result = commit(["tools/kore/src/a.ts"], ["test:related"]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /^pre-commit: related unit tests failed; run 'npm run test:related -- .+' in tools\/kore.+\n$/,
  );
});

test("a failing full unit suite blocks the commit with one actionable line that names four workers when unset", () => {
  const result = commit(["tools/kore/package.json"], ["test:unit"]);
  assert.notEqual(result.status, 0);
  assert.equal(
    result.stderr,
    "pre-commit: unit tests failed; run 'KORE_TEST_WORKERS=4 npm run test:unit' in tools/kore and fix them\n",
  );
});

test("a failing full unit suite names the KORE_TEST_WORKERS value that is already set", () => {
  const result = commit(["tools/kore/package.json"], ["test:unit"], {
    workers: "6",
  });
  assert.notEqual(result.status, 0);
  assert.equal(
    result.stderr,
    "pre-commit: unit tests failed; run 'KORE_TEST_WORKERS=6 npm run test:unit' in tools/kore and fix them\n",
  );
});

for (const file of ["tools/harness/src/a.ts", "tools/harness/tests/a.ts"]) {
  test(`staging ${file} runs the harness typecheck and only its related tests, not kore's`, () => {
    const result = commit([file]);
    assert.equal(result.status, 0);
    assert.match(result.npmCalls, /^harness run check/m);
    assert.match(
      result.npmCalls,
      new RegExp(
        `^harness run test:related --silent -- ${file.slice(14)}$`,
        "m",
      ),
    );
    assert.doesNotMatch(result.npmCalls, /test:unit/);
    assert.doesNotMatch(result.npmCalls, /^kore /m);
  });
}

function relatedLine(result, pkg) {
  return result.npmCalls.match(
    new RegExp(`^${pkg} run test:related .*$`, "m"),
  )?.[0];
}

test("a staged source file runs its own specs, named like it or starting with its name and a hyphen, not the specs that import it", () => {
  const result = commit(["tools/harness/src/session/registry.ts"], [], {
    seed: {
      "tools/harness/src/session/registry.spec.ts": "x\n",
      "tools/harness/src/session/registry-find.spec.ts": "x\n",
      "tools/harness/src/session/registryx.spec.ts": "x\n",
      "tools/harness/src/session/registry.live.spec.ts": "x\n",
      "tools/harness/src/session/registry-live.live.spec.ts": "x\n",
      "tools/harness/src/session/report.spec.ts": "x\n",
      "tools/harness/src/session/nested/registry.spec.ts": "x\n",
    },
  });
  assert.equal(result.status, 0);
  assert.equal(
    relatedLine(result, "harness"),
    "harness run test:related --silent -- src/session/registry-find.spec.ts src/session/registry.spec.ts",
  );
});

test("a staged source file with no own spec keeps the run of the specs that import it", () => {
  const result = commit(["tools/harness/src/session/lonely.ts"], [], {
    seed: { "tools/harness/src/session/other.spec.ts": "x\n" },
  });
  assert.equal(result.status, 0);
  assert.equal(
    relatedLine(result, "harness"),
    "harness run test:related --silent -- src/session/lonely.ts",
  );
});

test("a staged spec file runs itself and no other spec", () => {
  const result = commit(["tools/kore/src/cluster/flags.spec.ts"], [], {
    seed: { "tools/kore/src/cluster/flags-extra.spec.ts": "x\n" },
  });
  assert.equal(result.status, 0);
  assert.equal(
    relatedLine(result, "kore"),
    "kore run test:related --silent -- src/cluster/flags.spec.ts",
  );
});

test("a staged live spec runs no unit test, since a live spec needs a cluster", () => {
  const result = commit(["tools/kore/src/cluster/flags.live.spec.ts"]);
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.npmCalls, /test:(related|unit)/);
});

test("a source file and its staged spec run the spec once", () => {
  const result = commit(
    ["tools/kore/src/cluster/flags.ts", "tools/kore/src/cluster/flags.spec.ts"],
    [],
    { seed: { "tools/kore/src/cluster/flags-extra.spec.ts": "x\n" } },
  );
  assert.equal(
    relatedLine(result, "kore"),
    "kore run test:related --silent -- src/cluster/flags-extra.spec.ts src/cluster/flags.spec.ts",
  );
});

test("a test-support file runs only its own specs, never the specs that import it as a fixture", () => {
  const result = commit(
    [
      "tools/harness/src/session/registry.ts",
      "tools/harness/src/session/deps-support.ts",
    ],
    [],
    {
      seed: {
        "tools/harness/src/session/registry.spec.ts": "x\n",
        "tools/harness/src/session/deps-support.spec.ts": "x\n",
        "tools/harness/src/session/exec.spec.ts":
          'import "./deps-support.js"\n',
      },
    },
  );
  assert.equal(result.status, 0);
  assert.equal(
    relatedLine(result, "harness"),
    "harness run test:related --silent -- src/session/deps-support.spec.ts src/session/registry.spec.ts",
  );
});

test("staging only a test-support file typechecks but runs no related tests", () => {
  const result = commit(["tools/harness/src/session/deps-support.ts"]);
  assert.equal(result.status, 0);
  assert.match(result.npmCalls, /^harness run check/m);
  assert.doesNotMatch(result.npmCalls, /test:(related|unit)/);
});

for (const file of [
  "tools/harness/package.json",
  "tools/harness/package-lock.json",
  "tools/harness/tsconfig.json",
  "tools/harness/vitest.config.ts",
]) {
  test(`staging ${file} runs the harness typecheck and the full harness unit suite`, () => {
    const result = commit([file]);
    assert.equal(result.status, 0);
    assert.match(result.npmCalls, /^harness run check/m);
    assert.match(result.npmCalls, /^harness run test:unit/m);
    assert.doesNotMatch(result.npmCalls, /test:related/);
  });
}

test("staging only unrelated files runs no harness checks", () => {
  const result = commit([
    "tools/kore/src/a.ts",
    "README.md",
    "skills/handoff/SKILL.md",
  ]);
  assert.equal(result.status, 0);
  assert.doesNotMatch(
    result.npmCalls,
    /^harness run (check|test:unit|test:related)/m,
  );
});

test("a type-broken harness file blocks the commit with one actionable line and skips the harness tests", () => {
  const result = commit(["tools/harness/src/a.ts"], ["harness:check"]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /^pre-commit: harness typecheck failed; run .+tools\/harness.+\n$/,
  );
  assert.doesNotMatch(result.calls, /test:(unit|related)/);
});

test("a failing related harness test blocks the commit with one actionable line", () => {
  const result = commit(["tools/harness/src/a.ts"], ["harness:test:related"]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /^pre-commit: harness related tests failed; run 'npm run test:related -- .+' in tools\/harness.+\n$/,
  );
});

test("failing full harness unit tests block the commit with one actionable line", () => {
  const result = commit(["tools/harness/package.json"], ["harness:test:unit"]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /^pre-commit: harness unit tests failed; run .+tools\/harness.+\n$/,
  );
});

test("staging a .claude/hooks file runs no test command, since hook tests are integration tests", () => {
  const result = commit([".claude/hooks/a.mjs"]);
  assert.equal(result.status, 0);
  assert.equal(result.npmCalls, "");
  assert.doesNotMatch(result.calls, /node --test/);
});

test("staging a workflow, skill, .claude or .codex file runs no harness hook check, since hook checks are integration tests", () => {
  for (const file of [
    ".github/workflows/a.yml",
    "skills/a/SKILL.md",
    ".claude/a.json",
    ".codex/a.toml",
  ]) {
    const result = commit([file]);
    assert.equal(result.status, 0, file);
    assert.equal(result.npmCalls, "", file);
    assert.doesNotMatch(result.calls, /harness\.mjs hook/, file);
  }
});

test("a wrong skill link or workflow permission does not block the commit, since no check runs at commit", () => {
  const result = commit(
    [".github/workflows/a.yml", "skills/a/SKILL.md"],
    ["node"],
  );
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
});

test("staging nothing under .github/workflows, skills, .claude or .codex does not check workflow permissions", () => {
  const result = commit(["tools/kore/src/a.ts"]);
  assert.doesNotMatch(result.calls, /workflow-permissions/);
});

test("staging nothing under skills, .claude or .codex does not check skill links", () => {
  const result = commit(["tools/kore/src/a.ts"]);
  assert.doesNotMatch(result.calls, /skill-links/);
});

test("staging a scanned source file runs the Semgrep rules on it through the pinned toolchain", () => {
  const result = commit(["tools/kore/src/a.ts"], []);
  assert.equal(result.status, 0);
  assert.match(
    result.calls,
    /^semgrep scan .*--config infra\/policies\/semgrep\/kore-node\.yaml --error .*tools\/kore\/src\/a\.ts$/m,
  );
  const lines = result.calls.split("\n");
  assert.match(
    lines[lines.findIndex((l) => l.startsWith("semgrep ")) - 1],
    /^mise exec -- /,
  );
});

test("a commit with no scannable source skips Semgrep", () => {
  for (const files of [
    ["README.md"],
    ["tools/kore/src/a.spec.ts"],
    ["infra/charts/c/values.yaml"],
  ]) {
    const result = commit(files, []);
    assert.equal(result.status, 0);
    assert.doesNotMatch(result.calls, /semgrep/, files.join());
  }
});

test("a Semgrep finding blocks the commit with one actionable line", () => {
  const result = commit(["tools/kore/src/a.ts"], ["semgrep"]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /^pre-commit: SAST found a problem in the staged files; run 'mise run scan-sast' and fix it\n$/,
  );
});

test("a missing semgrep blocks the commit by saying to install it, not that SAST found a problem", () => {
  const result = commit(["tools/kore/src/a.ts"], ["semgrep:version"]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /^pre-commit: semgrep is missing; run 'mise install'\n$/,
  );
  assert.doesNotMatch(result.calls, /semgrep scan/);
});

test("committing the same staged tree again runs no tests and says so", () => {
  const result = commit(["tools/kore/src/a.ts"], [], { rerun: {} });
  assert.equal(result.status, 0);
  assert.match(result.stderr, /tests already passed at tree [0-9a-f]{40}/);
  assert.doesNotMatch(result.npmCalls, /test:related/);
  assert.match(result.calls, /run check/, "the typecheck still runs");
});

test("a changed staged tree runs its related tests again", () => {
  const result = commit(["tools/kore/src/a.ts"], [], {
    rerun: { stage: ["tools/kore/src/b.ts"] },
  });
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.stderr, /already passed/);
  assert.match(result.npmCalls, /^kore run test:related .*src\/b\.ts/m);
});

test("a failing test blocks the commit and the next attempt still runs it", () => {
  const result = commit(["tools/kore/src/a.ts"], ["test:related"], {
    rerun: {},
  });
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stderr, /already passed/);
  assert.match(result.npmCalls, /test:related/);
});

test("a crashing tree check still runs the tests and never blocks the commit", () => {
  const result = commit(["tools/kore/src/a.ts"], [], { gitCrash: true });
  assert.equal(result.status, 0);
  assert.match(result.npmCalls, /^kore run test:related /m);
  assert.doesNotMatch(result.stderr, /already passed/);
});

test("a crashing tree check does not hide a failing test", () => {
  const result = commit(["tools/kore/src/a.ts"], ["test:related"], {
    gitCrash: true,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /related unit tests failed/);
});

test("a staged comment refuses the commit, names the fix and runs no later check", () => {
  const result = commit(["tools/kore/src/a.ts"], ["lint:comments"]);
  assert.notEqual(result.status, 0);
  assert.equal(
    result.stderr,
    "pre-commit: the comment check failed; run 'mise run lint:comments <files>', then remove the reported comments or fix the error it prints\n",
  );
  assert.doesNotMatch(result.calls, /semgrep|run check|test:related/);
});

test("the comment check gets exactly the staged files that still exist, through the pinned toolchain", () => {
  const result = commit(["a.sh", "b.yaml"], [], { deleting: ["gone.sh"] });
  assert.equal(result.status, 0);
  assert.match(
    result.calls,
    /^mise exec -- mise run lint:comments -- a\.sh b\.yaml$/m,
  );
  assert.doesNotMatch(result.calls, /gone\.sh/);
});

test("the YAML collection check gets only the staged YAML files that still exist", () => {
  const result = commit(["a.sh", "b.yaml", "c.yml"], [], {
    deleting: ["gone.yaml"],
  });
  assert.equal(result.status, 0);
  assert.match(
    result.calls,
    /^mise exec -- mise run lint:yaml-flow -- b\.yaml c\.yml$/m,
  );
});

test("a commit with no YAML file skips the YAML collection check", () => {
  const result = commit(["a.sh"]);
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.calls, /lint:yaml-flow/);
});

test("a staged multi-line YAML collection refuses the commit and names the fix", () => {
  const result = commit(["b.yaml"], ["lint:yaml-flow"]);
  assert.notEqual(result.status, 0);
  assert.equal(
    result.stderr,
    "pre-commit: the YAML collection check failed; run 'mise run lint:yaml-flow --fix <files>' and stage the result, then write any it still reports in block style by hand or fix the error it prints\n",
  );
});
