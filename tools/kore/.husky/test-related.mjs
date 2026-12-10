import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readRelatedTestsInCi } from "./related-tests-flag.mjs";
import { plan } from "./related-tests.mjs";
import { readTypeAwareLintInCi } from "./type-aware-lint-flag.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
export const CI_CHECK_ENV = "KORE_CI_CHECK";
const PACKAGES = [
  {
    name: "kore",
    dir: "tools/kore",
    lintRoots: ["src/", "integration/"],
  },
  {
    name: "harness",
    dir: "tools/harness",
    lintRoots: ["src/", "tests/", "integration/", "lint/"],
  },
];

const LINTABLE = /\.(ts|mjs)$/;

function lintStep(dir, lintRoots, files) {
  const own = files
    .filter((f) => f.startsWith(`${dir}/`))
    .map((f) => f.slice(dir.length + 1))
    .filter(
      (f) =>
        LINTABLE.test(f) && lintRoots.some((prefix) => f.startsWith(prefix)),
    );
  if (own.length === 0) {
    return [];
  }
  return [
    { cwd: dir, args: ["run", "lint:changed", "--silent", "--", ...own] },
  ];
}

function lintSteps(dir, lintRoots, files, typeAwareLintInCi) {
  if (!typeAwareLintInCi) {
    return [{ cwd: dir, args: ["run", "lint", "--silent"] }];
  }
  return lintStep(dir, lintRoots, files);
}

export function specsOnlyFor(env, relatedTestsInCi) {
  return relatedTestsInCi && env[CI_CHECK_ENV] !== "true";
}

function changedSpecs(dir, files) {
  const prefix = `${dir}/`;
  return new Set(
    files
      .filter((f) => f.startsWith(prefix))
      .map((f) => f.slice(prefix.length))
      .filter((f) => f.endsWith(".spec.ts") && !f.endsWith(".live.spec.ts")),
  );
}

function changedSpecsOnly(pkg, files, planned) {
  if (planned.mode !== "related") {
    return planned;
  }
  const changed = changedSpecs(pkg.dir, files);
  const kept = planned.files.filter((f) => changed.has(f));
  return kept.length === 0
    ? { mode: "none", files: [] }
    : { mode: "related", files: kept };
}

export function commands(files, typeAwareLintInCi, specsOnly = false) {
  const steps = [];
  for (const pkg of PACKAGES) {
    const { dir, lintRoots } = pkg;
    const planned = plan(pkg.name, files);
    const { mode, files: related } = specsOnly
      ? changedSpecsOnly(pkg, files, planned)
      : planned;
    const touched = files.some((f) => f.startsWith(`${dir}/`));
    if (!touched && planned.mode === "none") {
      continue;
    }
    steps.push(
      { cwd: dir, args: ["run", "check", "--silent"] },
      ...lintSteps(dir, lintRoots, files, typeAwareLintInCi),
    );
    if (mode === "full") {
      steps.push({ cwd: dir, args: ["run", "test:unit", "--silent"] });
    } else if (mode === "related") {
      steps.push({
        cwd: dir,
        args: ["run", "test:related", "--silent", "--", ...related],
      });
    }
  }
  return steps;
}

export function run(
  files,
  exec = spawnSync,
  typeAwareLintInCi = readTypeAwareLintInCi(root),
  specsOnly = false,
) {
  let first = 0;
  for (const step of commands(files, typeAwareLintInCi, specsOnly)) {
    const result = exec("npm", step.args, {
      cwd: join(root, step.cwd),
      stdio: "inherit",
    });
    if (result.status !== 0) {
      process.stderr.write(
        `test-related: \`npm ${step.args.join(" ")}\` failed in ${step.cwd}; fix it and rerun\n`,
      );
      first ||= result.status ?? 1;
    }
  }
  return first;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv
    .slice(2)
    .map((f) => relative(root, resolve(f)))
    .filter((f) => !f.startsWith(".."));
  if (files.length === 0) {
    process.stderr.write(
      "test-related: name the changed files, for example `mise run test-related tools/kore/src/cli/flags.ts`\n",
    );
    process.exit(2);
  }
  process.exit(
    run(
      files,
      spawnSync,
      readTypeAwareLintInCi(root),
      specsOnlyFor(process.env, readRelatedTestsInCi(root)),
    ),
  );
}
