import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

describe("isTooling: paths", () => {
  it.each([
    "tools/harness/src/judge/hints.ts",
    ".claude/agents/judge.md",
    "skills/x/SKILL.md",
    "tools/kore/tests/a.ts",
    "tools/kore/.husky/pre-commit",
    "tools/kore/scripts/x.sh",
    "tools/kore/vitest.config.ts",
    "tools/kore/lint-staged.config.js",
    "tools/kore/.oxlintrc.json",
    ".github/workflows/check.yml",
    ".github/workflows/full.yml",
    ".github/workflows/nightly.yml",
    ".github/workflows/integration.yml",
    ".github/workflows/release.yaml",
    "tools/kore/integration-setup.ts",
    "tools/kore/integration/ops/ops-support.ts",
    "tools/kore/integration/app-up.spec.ts",
    ".mise.toml",
    "tools/kore/src/testing/mock.ts",
    "tools/kore/src/app/app-fixtures.ts",
    "tools/kore/src/cli/cli-dispatch.fixtures.ts",
    "tools/kore/src/cli/runner-support.ts",
    "tools/kore/src/cli/unconverted.txt",
    "apps/web/unconverted.txt",
  ])("%s is tooling", (path) => {
    expect(isTooling(file(path))).toBe(true);
  });

  it.each([
    "tools/kore/src/cli/main.ts",
    ".github/workflows/deploy.yml",
    ".github/workflows/release.yml",
    ".github/workflows/release.yaml.bak",
    "infra/release.yaml",
    "apps/web/values.yaml",
    "infra/environments/local/environment.yaml",
    "infra/charts/x/values.yaml",
    "catalog/a.yaml",
    "something/else.ts",
    "x/tools/harness/a.ts",
    "tools/kore/src/foo-support.ts.bak",
    "tools/kore/src/cli/testing/x.ts",
    "tools/kore/src/x.config.ts",
    ".github/workflows/check.yml.bak",
    ".github/workflows/merge.yml",
    "docs/.github/workflows/integration.yml",
    "apps/web/integration-setup.ts",
    "tools/kore/src/integration-setup.ts",
    "mise.toml.bak",
    "infra/.mise.toml",
    ".mise.toml.bak",
    ".Claude/x",
    "tools/kore/tsconfig.json",
    "tools/kore/.npmrc",
    "tools/kore/src/cli/unconverted.txt.bak",
    "tools/kore/src/cli/unconverted-list.ts",
    "tools/kore/.oxlintrc.jsonc-extra",
    "tools/kore/src/.oxlintrc.json",
    "tools/kore/.oxlintrc.json.bak",
    "apps/web/.oxlintrc.json",
    "tools/kore/src/cli/cli.ts",
    "tools/kore/integration-notes/x.ts",
    "tools/kore/integration.ts",
    "tools/kore/src/integration/x.ts",
    "tools/kore/src/ops/integration/ops.ts",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: lint and scanner config", () => {
  it.each([
    "sgconfig.yml",
    "ast-grep/rules/no-comments.yml",
    "infra/policies/semgrep/rules.yaml",
    "infra/policies/semgrep/tests/fixture.ts",
  ])("%s is tooling", (path) => {
    expect(isTooling(file(path))).toBe(true);
  });

  it("leaves an admission policy outside semgrep as product", () => {
    expect(isTooling(file("infra/policies/gatekeeper/limits.yaml"))).toBe(
      false,
    );
  });
});

describe("isTooling: the codex skill links", () => {
  it.each([".codex/skills/plan-feature", ".codex/skills/add-command"])(
    "%s is tooling: a skill link is a symlink to skills/, which is tooling",
    (path) => {
      expect(isTooling(file(path))).toBe(true);
    },
  );

  it.each([
    ".codex/config.toml",
    ".codex/agents/x.toml",
    ".codex/skills-old/x/SKILL.md",
    ".codex/skillsx",
    ".Codex/skills/x",
    "x/.codex/skills/a",
  ])("%s is product: only the skills directory is tooling", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: the PR declaration workflow", () => {
  it("is tooling for the exact workflow file", () => {
    expect(isTooling(file(".github/workflows/pr-declaration.yml"))).toBe(true);
  });

  it.each([
    ".github/workflows/deploy.yml",
    ".github/workflows/pr-declaration.yaml",
    ".github/workflows/pr-declaration.yml.bak",
    ".github/workflows/nested/pr-declaration.yml",
    "docs/.github/workflows/pr-declaration.yml",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: the live workflow", () => {
  it("is tooling for the exact workflow file", () => {
    expect(isTooling(file(".github/workflows/live.yml"))).toBe(true);
  });

  it.each([
    ".github/workflows/live.yaml",
    ".github/workflows/live.yml.bak",
    ".github/workflows/nested/live.yml",
    ".github/workflows/live-deploy.yml",
    "docs/.github/workflows/live.yml",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: the full workflow", () => {
  it("is tooling for the exact workflow file", () => {
    expect(isTooling(file(".github/workflows/full.yml"))).toBe(true);
  });

  it.each([
    ".github/workflows/full.yaml",
    ".github/workflows/full-deploy.yml",
    ".github/workflows/full.yml.bak",
    ".github/workflows/nested/full.yml",
    "docs/.github/workflows/full.yml",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: live helpers", () => {
  it.each([
    "tools/kore/src/platform/gateway-cluster.live.ts",
    "tools/kore/src/platform/upstream.live.ts",
  ])("%s is tooling", (path) => {
    expect(isTooling(file(path))).toBe(true);
  });

  it.each([
    "tools/kore/src/platform/foo.ts",
    "tools/kore/foo.live.ts",
    "infra/platform/foo.live.ts",
    "apps/web/foo.live.ts",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: measurement helpers", () => {
  it.each([
    "tools/kore/src/platform/footprint-measurement.ts",
    "tools/kore/src/platform/footprint-parse.ts",
    "tools/kore/src/platform/footprint-verdict.ts",
    "tools/kore/src/platform/ingress-host-parse.ts",
    "tools/kore/src/platform/ingress-host.ts",
    "tools/kore/src/platform/ingress-rated-measurement.ts",
    "tools/kore/src/platform/ingress-measurement.ts",
    "tools/kore/src/platform/route-load.ts",
    "tools/kore/src/platform/golden-path-routes.ts",
    "tools/kore/src/platform/golden-path-scale-check.ts",
  ])("%s is tooling", (path) => {
    expect(isTooling(file(path))).toBe(true);
  });

  it.each([
    "tools/kore/src/platform/footprint-summary.ts",
    "tools/kore/src/platform/footprint-measurement.ts.bak",
    "tools/kore/src/platform/footprint-other-parse.ts",
    "tools/kore/src/platform/ingress-measurement.ts.bak",
    "tools/kore/src/platform/ingress-metrics.ts",
    "tools/kore/src/platform/ingress-pacing.ts",
    "tools/kore/src/platform/gateway-parse.ts",
    "tools/kore/src/platform/other-measurement.ts",
    "tools/kore/src/platform/golden-path-delivery.ts",
    "tools/kore/src/platform/nested/route-load.ts",
    "tools/kore/src/platform/nested/footprint-parse.ts",
    "tools/kore/src/cli/footprint-parse.ts",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: rulesets", () => {
  it("is tooling for a ruleset JSON file directly under .github/rulesets", () => {
    expect(isTooling(file(".github/rulesets/main.json"))).toBe(true);
  });

  it.each([
    ".github/rulesets/main.yaml",
    ".github/rulesets/main.json.bak",
    ".github/rulesets/nested/main.json",
    ".github/rulesets/",
    ".github/other.json",
    "infra/rulesets/main.json",
  ])("%s is product", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});

describe("isTooling: renames", () => {
  it("is tooling when both the old and the new path are tooling", () => {
    expect(isTooling(file("skills/b.md", [], "tools/harness/a.ts"))).toBe(true);
  });

  it("is product when a product file is renamed into a tooling name", () => {
    expect(
      isTooling(
        file("tools/kore/src/gate-support.ts", [], "tools/kore/src/gate.ts"),
      ),
    ).toBe(false);
    expect(
      isTooling(file("skills/values.yaml", [], "apps/web/values.yaml")),
    ).toBe(false);
  });

  it("is tooling when a test-support file moves from tools/kore/src into tools/kore/integration", () => {
    expect(
      isTooling(
        file(
          "tools/kore/integration/ops/ops-support.ts",
          [],
          "tools/kore/src/ops/upgrade.fixtures.ts",
        ),
      ),
    ).toBe(true);
  });

  it("is tooling when a test-support file is renamed to a live helper in tools/kore/src", () => {
    expect(
      isTooling(
        file(
          "tools/kore/src/platform/gateway-cluster.live.ts",
          [],
          "tools/kore/src/platform/gateway-cluster-support.ts",
        ),
      ),
    ).toBe(true);
  });

  it("is product when a live helper moves out of tools/kore/src", () => {
    expect(
      isTooling(
        file(
          "tools/kore/foo.live.ts",
          [],
          "tools/kore/src/platform/upstream.live.ts",
        ),
      ),
    ).toBe(false);
  });

  it("is product when a production file moves into tools/kore/integration", () => {
    expect(
      isTooling(
        file(
          "tools/kore/integration/ops/ops.ts",
          [],
          "tools/kore/src/ops/ops.ts",
        ),
      ),
    ).toBe(false);
  });

  it("is product when package.json is renamed", () => {
    expect(isTooling(file("tools/kore/package.json", [], "package.json"))).toBe(
      false,
    );
  });
});

describe("isTooling: .gitignore", () => {
  it("is tooling when its only change adds the test-results ignore line", () => {
    expect(
      isTooling(
        file(".gitignore", [
          [ctx("skills/bin/harness.mjs.*.tmp"), add("test-results/")],
        ]),
      ),
    ).toBe(true);
  });

  it.each([
    ["adds another ignore line", [add("cosign.key")]],
    ["removes the test-results line", [del("test-results/")]],
    [
      "adds the test-results line beside another line",
      [add("test-results/"), add("secrets.txt")],
    ],
  ])("is product when it %s", (_, lines) => {
    expect(isTooling(file(".gitignore", [lines]))).toBe(false);
  });
});

describe("isTooling: issue forms", () => {
  it.each([
    ".github/ISSUE_TEMPLATE/decision-brief.yml",
    ".github/ISSUE_TEMPLATE/decision-brief.yaml",
  ])("%s is tooling: a tracker form runs nothing in a cluster", (path) => {
    expect(isTooling(file(path))).toBe(true);
  });

  it.each([
    ".github/ISSUE_TEMPLATE/decision-brief.yml.bak",
    "docs/.github/ISSUE_TEMPLATE/decision-brief.yml",
    ".github/ISSUE_TEMPLATE/sub/decision-brief.yml",
  ])("%s is product: only a form at the issue-template root counts", (path) => {
    expect(isTooling(file(path))).toBe(false);
  });
});
