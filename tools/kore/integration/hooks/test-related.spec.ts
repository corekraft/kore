import assert from "node:assert/strict";
import { describe, test } from "vitest";

interface Step {
  cwd: string;
  args: string[];
}
const modulePath = "../../.husky/test-related.mjs";
const { commands, run } = (await import(modulePath)) as {
  commands: (files: string[], typeAwareLintInCi: boolean) => Step[];
  run: (
    files: string[],
    exec: (cmd: string, args: string[]) => { status: number },
    typeAwareLintInCi: boolean,
  ) => number;
};

describe("test-related with the type-aware-lint-in-ci flag on", () => {
  test("a kore source file runs the kore typecheck, lint of that file and only its related tests", () => {
    assert.deepEqual(commands(["tools/kore/src/a/b.ts"], true), [
      { cwd: "tools/kore", args: ["run", "check", "--silent"] },
      {
        cwd: "tools/kore",
        args: ["run", "lint:changed", "--silent", "--", "src/a/b.ts"],
      },
      {
        cwd: "tools/kore",
        args: ["run", "test:related", "--silent", "--", "src/a/b.ts"],
      },
    ]);
  });

  test("a harness source file runs the harness steps, not kore's", () => {
    const out = commands(["tools/harness/src/x.ts"], true);
    assert.deepEqual(
      out.map((step) => step.cwd),
      ["tools/harness", "tools/harness", "tools/harness"],
    );
    assert.deepEqual(out[1]?.args, [
      "run",
      "lint:changed",
      "--silent",
      "--",
      "src/x.ts",
    ]);
    assert.deepEqual(out[2]?.args, [
      "run",
      "test:related",
      "--silent",
      "--",
      "src/x.ts",
    ]);
  });

  test("a local run never starts the type-aware lint, which only CI check runs", () => {
    const all = JSON.stringify(
      commands(["tools/kore/src/a.ts", "tools/harness/src/x.ts"], true),
    );
    assert.doesNotMatch(all, /"lint","--silent"/);
    assert.match(all, /"lint:changed"/);
  });
});

describe("test-related with the type-aware-lint-in-ci flag on: which files are linted", () => {
  test("a config change runs the whole unit suite and no lint, as the hook does", () => {
    assert.deepEqual(commands(["tools/kore/package.json"], true), [
      { cwd: "tools/kore", args: ["run", "check", "--silent"] },
      { cwd: "tools/kore", args: ["run", "test:unit", "--silent"] },
    ]);
  });

  test("a file outside the package's lint roots is not linted, as its lint script does not lint it", () => {
    assert.deepEqual(commands(["tools/kore/vitest.config.ts"], true), [
      { cwd: "tools/kore", args: ["run", "check", "--silent"] },
      { cwd: "tools/kore", args: ["run", "test:unit", "--silent"] },
    ]);
  });

  test("a package with no lintable file runs no lint step", () => {
    assert.deepEqual(commands(["tools/kore/README.md"], true), [
      { cwd: "tools/kore", args: ["run", "check", "--silent"] },
    ]);
  });

  test("a failing step does not stop the later ones, and the first failure's code is returned", () => {
    const seen: string[][] = [];
    const statuses = [0, 3, 4];
    const code = run(
      ["tools/kore/src/a.ts"],
      (_cmd, args) => {
        seen.push(args);
        return { status: statuses[seen.length - 1] ?? 0 };
      },
      true,
    );
    assert.equal(code, 3);
    assert.equal(seen.length, 3);
    assert.equal(seen[2]?.[1], "test:related");
  });

  test("it never starts an integration or live run", () => {
    const all = JSON.stringify(
      commands(["tools/kore/src/a.ts", "tools/harness/package.json"], true),
    );
    assert.doesNotMatch(all, /integration|live|k3d|cluster/);
  });

  test("files outside both packages run nothing", () => {
    assert.deepEqual(commands(["README.md", "docs/index.md"], true), []);
  });
});

describe("test-related with the type-aware-lint-in-ci flag off", () => {
  test("a kore source file keeps the type-aware lint of its whole package, as before the flag", () => {
    assert.deepEqual(commands(["tools/kore/src/a/b.ts"], false), [
      { cwd: "tools/kore", args: ["run", "check", "--silent"] },
      { cwd: "tools/kore", args: ["run", "lint", "--silent"] },
      {
        cwd: "tools/kore",
        args: ["run", "test:related", "--silent", "--", "src/a/b.ts"],
      },
    ]);
  });

  test("a config change keeps the type-aware lint next to the whole unit suite", () => {
    assert.deepEqual(commands(["tools/kore/package.json"], false), [
      { cwd: "tools/kore", args: ["run", "check", "--silent"] },
      { cwd: "tools/kore", args: ["run", "lint", "--silent"] },
      { cwd: "tools/kore", args: ["run", "test:unit", "--silent"] },
    ]);
  });

  test("a run with the flag off runs the whole-package lint, in the same order as before the flag", () => {
    const seen: string[][] = [];
    run(
      ["tools/kore/src/a.ts"],
      (_cmd, args) => {
        seen.push(args);
        return { status: 0 };
      },
      false,
    );
    assert.deepEqual(seen[1], ["run", "lint", "--silent"]);
  });
});
