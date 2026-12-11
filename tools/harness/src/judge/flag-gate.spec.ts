import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  refusalOf,
  type GateFile,
  type GateRange,
  type RefusalDeps,
} from "./flag-gate.js";
import { featuresOf } from "./overlay-features.js";

vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn() }));

const CHART = "infra/charts/app";
const BASE = "base-sha";
const HEAD = "head-sha";
const RANGE: GateRange = { base: BASE, head: HEAD };
const OVERLAY = '{"features":{}}';
const CLEAN_TEMPLATE = "kind: Deployment\nreplicas: 1\n";

const TEMPLATE = `${CHART}/templates/workload.yaml`;
const VALUES = `${CHART}/values.yaml`;
const CHART_GOLDEN =
  "tools/kore/integration/config/fixtures/golden-path-workload-safety-defaults.golden.yaml";
const CHART_SPEC =
  "tools/kore/integration/config/golden-path-safety-defaults-chart.spec.ts";

function edited(path: string): GateFile {
  return { path, previousPath: path, change: "modified", modeChanged: false };
}

function inputs(overrides: Partial<RefusalDeps> = {}): RefusalDeps {
  return {
    templatesAt: vi.fn(() => [CLEAN_TEMPLATE]),
    overlaysAt: vi.fn(() => [OVERLAY, OVERLAY]),
    ...overrides,
  };
}

function refusalFor(files: GateFile[], deps: RefusalDeps = inputs()) {
  return refusalOf(files, CHART, RANGE, deps);
}

beforeEach(() => {
  vi.mocked(featuresOf).mockImplementation((text) =>
    text === undefined ? null : {},
  );
});

describe("the flag-gate passes a content edit that it can compare", () => {
  it.each([TEMPLATE, VALUES, CHART_GOLDEN, CHART_SPEC])(
    "lets an edit of %s through when the templates and overlays read",
    (path) => {
      expect(refusalFor([edited(path)])).toBeNull();
    },
  );
});

describe("the flag-gate refuses a file it cannot gate", () => {
  it("refuses a change that names no file, and says so", () => {
    expect(refusalFor([])).toContain("names no file");
  });

  it.each([
    "tools/kore/src/platform/golden-path-delivery.ts",
    `${CHART}/values.schema.json`,
    `${CHART}/Chart.yaml`,
    `${CHART}/crds/workload.yaml`,
    "infra/charts/other/templates/workload.yaml",
  ])("refuses an edit of %s and names that path", (path) => {
    expect(refusalFor([edited(path)])).toContain(path);
  });

  it.each([
    ["a deleted file", { change: "deleted" as const }],
    ["a renamed file", { change: "renamed" as const }],
    ["a copied file", { change: "copied" as const }],
    ["a mode change", { modeChanged: true }],
  ])("refuses %s and asks for an edit in place", (_name, override) => {
    const file: GateFile = { ...edited(TEMPLATE), ...override };
    expect(refusalFor([file])).toContain("edit in place");
  });
});

describe("the flag-gate refuses a template that a render cannot show", () => {
  it.each([
    ["lookup, whose result depends on the cluster", 'lookup "v1" "Secret"'],
    ["the cluster capabilities", ".Capabilities.KubeVersion"],
  ])("refuses a template that uses %s", (_reason, read) => {
    const deps = inputs({ templatesAt: vi.fn(() => [`{{ ${read} }}`]) });
    expect(refusalFor([edited(VALUES)], deps)).toContain(
      "lookup or .Capabilities",
    );
  });

  it("refuses a template read at the head and names the head commit", () => {
    const deps = inputs({
      templatesAt: vi.fn((commit: string) =>
        commit === HEAD ? ['{{ lookup "v1" "Secret" }}'] : [CLEAN_TEMPLATE],
      ),
    });
    expect(refusalFor([edited(VALUES)], deps)).toContain(HEAD);
  });

  it("refuses a lookup left in the base templates even when the head is clean, and names the base commit", () => {
    const deps = inputs({
      templatesAt: vi.fn((commit: string) =>
        commit === BASE ? ['{{ lookup "v1" "Secret" }}'] : [CLEAN_TEMPLATE],
      ),
    });
    expect(refusalFor([edited(VALUES)], deps)).toContain(BASE);
  });
});

describe("the flag-gate refuses an overlay whose flags it cannot read", () => {
  it("refuses an overlay that cannot be read at the base, and names the base commit", () => {
    const deps = inputs({
      overlaysAt: vi.fn((commit: string) =>
        commit === BASE ? [undefined] : [OVERLAY],
      ),
    });
    const reason = refusalFor([edited(VALUES)], deps);
    expect(reason).toContain("could not be read");
    expect(reason).toContain(BASE);
  });

  it("tells the writer to land a base-commit fix on the base branch, not this change", () => {
    const deps = inputs({
      overlaysAt: vi.fn((commit: string) =>
        commit === BASE ? [undefined] : [OVERLAY],
      ),
    });
    expect(refusalFor([edited(VALUES)], deps)).toContain("base branch first");
  });

  it("refuses an overlay that cannot be read at the head", () => {
    const deps = inputs({
      overlaysAt: vi.fn((commit: string) =>
        commit === HEAD ? [OVERLAY, undefined] : [OVERLAY],
      ),
    });
    expect(refusalFor([edited(VALUES)], deps)).toContain(HEAD);
  });
});
