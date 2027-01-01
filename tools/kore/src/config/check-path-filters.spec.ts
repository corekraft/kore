import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { compare, type Filter, type Repo } from "./check-path-filters.js";
import { findRoot } from "./index.js";

const CHECK = ".github/workflows/check.yml";
const BUILD_SCRIPT = ".github/scripts/build-release-images.sh";

type Steps = {
  jobs?: Record<string, { steps?: Array<{ id?: string; run?: string }> }>;
};

function repoAt(root: string): Repo {
  const stat = (path: string) => {
    const full = join(root, path);
    return existsSync(full) ? statSync(full) : undefined;
  };
  return {
    read: (path) =>
      stat(path)?.isFile() ? readFileSync(join(root, path), "utf8") : undefined,
    kind: (path) => {
      const found = stat(path);
      if (found === undefined) {
        return undefined;
      }
      return found.isDirectory() ? "directory" : "file";
    },
  };
}

function withFiles(base: Repo, files: Map<string, string>): Repo {
  return {
    read: (path) => files.get(path) ?? base.read(path),
    kind: (path) => (files.has(path) ? "file" : base.kind(path)),
  };
}

async function loaded(): Promise<{
  root: string;
  repo: Repo;
  checkText: string;
  script: string;
}> {
  const root = await findRoot();
  return {
    root,
    repo: repoAt(root),
    checkText: readFileSync(join(root, CHECK), "utf8"),
    script: readFileSync(join(root, BUILD_SCRIPT), "utf8"),
  };
}

function pattern(text: string, expression: RegExp, name: string): RegExp {
  const found = text.match(expression)?.[1];
  if (found === undefined) {
    throw new Error(
      `${CHECK} has no ${name} path filter in the changes job. Restore its grep line, so the filter reads the changed paths.`,
    );
  }
  return new RegExp(found);
}

function releaseFilter(run: string): Filter {
  return {
    paths: pattern(
      run,
      /grep -qE '([^']+)' <<<"\$release_inputs"/,
      "release_images",
    ),
    except: pattern(
      run,
      /release_inputs="\$\(grep -vE '([^']+)'/,
      "release_images",
    ),
  };
}

function secretsFilter(run: string): Filter {
  return {
    paths: pattern(
      run,
      /secrets_api_image=false\n\s*if grep -qE '([^']+)'/,
      "secrets_api_image",
    ),
  };
}

function changesRun(checkText: string): string {
  const run = (parse(checkText) as Steps).jobs?.changes?.steps?.find(
    (step) => step.id === "filter",
  )?.run;
  assert.ok(
    run !== undefined,
    `${CHECK} has no changes filter step with a run`,
  );
  return run;
}

test("every path the release images are built from is covered by the release_images filter, and the build script has six docker builds and two gradle projects", async () => {
  const { repo, checkText, script } = await loaded();
  const report = compare(
    script,
    releaseFilter(changesRun(checkText)),
    repo,
    "release_images",
  );
  assert.deepEqual(report.failures, []);
  assert.equal(report.builds, 6, "docker build lines the spec read");
  assert.deepEqual(report.projects, [
    "templates/kotlin-bff",
    "images/keycloak/session-mapper",
  ]);
});

test("the session mapper jar that the Keycloak image copies is covered only by a gradle project that builds it", async () => {
  const { repo, checkText, script } = await loaded();
  const moved = script.replace(
    "-p images/keycloak/session-mapper",
    "-p images/keycloak/other-project",
  );
  const report = compare(
    moved,
    releaseFilter(changesRun(checkText)),
    repo,
    "release_images",
  );
  assert.ok(
    report.failures.some((failure) => failure.includes("no gradle project of")),
    report.failures.join("\n"),
  );
});

test("the secrets API image build and each path its Dockerfile copies are covered by the secrets_api_image filter", async () => {
  const { repo, checkText } = await loaded();
  const job = (parse(checkText) as Steps).jobs?.["secrets-api-image-build"];
  const build = job?.steps?.find((step) =>
    step.run?.startsWith("docker build"),
  )?.run;
  assert.ok(
    build !== undefined,
    "check.yml job secrets-api-image-build has no docker build step",
  );
  const report = compare(
    build,
    secretsFilter(changesRun(checkText)),
    repo,
    "secrets_api_image",
  );
  assert.deepEqual(report.failures, []);
  assert.equal(report.builds, 1);
});

test("a made-up build line with an uncovered path fails the comparison", async () => {
  const { repo, checkText, script } = await loaded();
  const extra = withFiles(
    repo,
    new Map([
      ["docs/uncovered/Dockerfile", "FROM node:26\nCOPY notes.md /notes.md\n"],
      ["docs/uncovered/notes.md", "notes\n"],
    ]),
  );
  const made = `${script}\ndocker build --file docs/uncovered/Dockerfile --tag kore-release-check/uncovered:check docs/uncovered\n`;
  const report = compare(
    made,
    releaseFilter(changesRun(checkText)),
    extra,
    "release_images",
  );
  for (const path of ["docs/uncovered/Dockerfile", "docs/uncovered/notes.md"]) {
    assert.ok(
      report.failures.some((failure) =>
        failure.startsWith(`${path} is named by`),
      ),
      report.failures.join("\n"),
    );
  }
});

test("a build line whose Dockerfile the spec cannot read fails the comparison instead of passing", async () => {
  const { repo, checkText } = await loaded();
  const report = compare(
    "docker build --tag kore-release-check/missing:check apps/missing",
    releaseFilter(changesRun(checkText)),
    repo,
    "release_images",
  );
  assert.equal(report.failures.length, 1, report.failures.join("\n"));
  assert.match(
    report.failures[0] ?? "",
    /^cannot read apps\/missing\/Dockerfile, the Dockerfile of/,
  );
});

test("a COPY --from line is not read as a copied path, and a COPY that continues onto the next line fails", async () => {
  const { repo, checkText } = await loaded();
  const filter = releaseFilter(changesRun(checkText));
  const build =
    "docker build --tag kore-release-check/reference:check apps/reference";
  const stage = withFiles(
    repo,
    new Map([
      ["apps/reference/Dockerfile", "FROM a AS b\nCOPY --from=b /x /y\n"],
    ]),
  );
  assert.deepEqual(
    compare(build, filter, stage, "release_images").failures,
    [],
  );
  const continued = withFiles(
    repo,
    new Map([
      [
        "apps/reference/Dockerfile",
        "FROM a\nCOPY package.json \\\n  docs/x ./\n",
      ],
    ]),
  );
  const report = compare(build, filter, continued, "release_images");
  assert.ok(
    report.failures.some((failure) =>
      failure.includes("continues a COPY line"),
    ),
    report.failures.join("\n"),
  );
});
