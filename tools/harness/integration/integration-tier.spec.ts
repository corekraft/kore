import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, matchesGlob, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const harness = resolve(here, "..");
const kore = resolve(here, "../../kore");
const repo = resolve(here, "../../..");
const WORKFLOW = join(repo, ".github/workflows/integration.yml");

type Config = { test: { include?: string[]; exclude?: string[] } };
type Workflow = {
  on: unknown;
  concurrency: unknown;
  jobs: Record<
    string,
    { needs?: unknown; if?: string; steps?: { id?: string; run?: string }[] }
  >;
};

const workflow = (): Workflow =>
  JSON.parse(
    execFileSync("yq", ["-o=json", ".", WORKFLOW], { encoding: "utf8" }),
  );

const scriptsOf = (dir: string) =>
  (
    JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    }
  ).scripts;

const matchesAny = (patterns: string[] | undefined, file: string) =>
  (patterns ?? []).some((pattern) => matchesGlob(file, pattern));

it("runs the guard-bundle startup spec from the harness integration config", async () => {
  const { default: config } = (await import(
    join(harness, "vitest.integration.config.ts")
  )) as { default: Config };

  expect(
    matchesAny(config.test.include, "integration/guard-bundle.spec.ts"),
  ).toBe(true);
});

it("runs the integration tier one file at a time, with the hook-case timeout", async () => {
  const { default: config } = (await import(
    join(harness, "vitest.integration.config.ts")
  )) as {
    default: { test: { fileParallelism?: boolean; testTimeout?: number } };
  };

  expect(config.test.fileParallelism).toBe(false);
  expect(config.test.testTimeout).toBe(60_000);
});

it("moves the guard-bundle startup spec out of tests/, and out of the default bundle run", async () => {
  expect(existsSync(join(harness, "tests/guard-bundle.spec.ts"))).toBe(false);
  expect(existsSync(join(harness, "integration/guard-bundle.spec.ts"))).toBe(
    true,
  );

  const { default: config } = (await import(
    join(harness, "vitest.config.ts")
  )) as {
    default: {
      test: { projects: { test: Config["test"] & { name: string } }[] };
    };
  };
  const bundle = config.test.projects.find((p) => p.test.name === "bundle");

  expect(matchesAny(bundle?.test.include, "tests/guard-bundle.spec.ts")).toBe(
    false,
  );
});

it("gives kore an integration config that picks up integration specs only", async () => {
  const { default: config } = (await import(
    join(kore, "vitest.integration.config.ts")
  )) as { default: Config };

  expect(matchesAny(config.test.include, "integration/a.ts")).toBe(true);
  expect(matchesAny(config.test.include, "src/a.spec.ts")).toBe(false);
});

it("runs each package's integration tier from its own test:integration script", () => {
  expect(scriptsOf(harness)["test:integration"]).toBe(
    "vitest run --config vitest.integration.config.ts",
  );
  expect(scriptsOf(kore)["test:integration"]).toBe(
    "vitest run --config vitest.integration.config.ts --passWithNoTests",
  );
});

it("runs both packages' tiers from one local command", () => {
  const mise = readFileSync(join(repo, ".mise.toml"), "utf8");

  expect(mise).toMatch(
    /\[tasks\.test-integration\]\n(?:.*\n)*?run = \["mise run test-integration-kore", "mise run test-integration-harness"\]/,
  );
});

it("runs each package's tier from its own task, so the merge check can run the two in parallel", () => {
  const mise = readFileSync(join(repo, ".mise.toml"), "utf8");

  expect(mise).toMatch(
    /\[tasks\.test-integration-kore\]\n(?:.*\n)*?run = "mise install trufflehog && mise exec -- npm --prefix tools\/kore run test:integration"\n/,
  );
  expect(mise).toMatch(
    /\[tasks\.test-integration-harness\]\n(?:.*\n)*?run = "mise install yq && mise exec -- npm --prefix tools\/harness run test:integration"\n/,
  );
});

it("runs the integration tier in the nightly workflow, so its result shows in the run", () => {
  const nightly = readFileSync(
    join(repo, ".github/workflows/nightly.yml"),
    "utf8",
  );

  expect(nightly).toMatch(/^\s+run: mise run test-integration$/m);
});

it("runs on push to main, each pull request and each manual dispatch, one run per pull request with the older heads cancelled, a run of its own for each other run, and the aggregate after both tier jobs", () => {
  expect(workflow()).toMatchObject({
    on: {
      pull_request: null,
      push: { branches: ["main"] },
      workflow_dispatch: null,
    },
    concurrency: {
      group: expect.stringContaining("github.event.pull_request.number"),
      "cancel-in-progress": "${{ github.event_name == 'pull_request' }}",
    },
    jobs: {
      integration: {
        if: "always()",
        needs: ["changes", "integration-kore", "integration-harness"],
      },
    },
  });
});

it.each([
  ["kore", "integration-kore"],
  ["harness", "integration-harness"],
])("gates the %s tier job on its own path filter output", (pkg, job) => {
  const { needs, if: condition, steps } = workflow().jobs[job] ?? {};

  expect({ needs, condition }).toEqual({
    needs: "changes",
    condition: `needs.changes.outputs.${pkg} == 'true'`,
  });
  expect(steps?.map((s) => s.run)).toContain(
    `mise run test-integration-${pkg}`,
  );
});

const unitSpecs = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return unitSpecs(path);
    }
    return entry.name.endsWith(".spec.ts") ? [path] : [];
  });

it("starts no process and reads no built bundle in any harness unit spec", () => {
  const offenders = [
    ...unitSpecs(join(harness, "src")),
    ...unitSpecs(join(harness, "tests")),
  ].flatMap((file) => {
    const text = readFileSync(file, "utf8");
    const found: string[] = [];
    if (
      /^import(?! type)[^;]*from ["'](?:node:)?child_process["']/m.test(text) &&
      !/vi\.mock\(["'](?:node:)?child_process["']/.test(text)
    ) {
      found.push("imports child_process unmocked");
    }
    if (/readFile(?:Sync)?\([^)]*harness\.mjs/.test(text)) {
      found.push("reads the built harness bundle");
    }
    return found.map((reason) => `${relative(harness, file)}: ${reason}`);
  });

  expect(offenders).toEqual([]);
});
