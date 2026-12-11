import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  refusalOf,
  type GateFile,
  type GateRange,
  type RefusalDeps,
} from "./flag-gate.js";
import { strictFeaturesOf } from "./overlay-features.js";

vi.mock("./overlay-features.js", () => ({ strictFeaturesOf: vi.fn() }));

const CHART = "infra/charts/golden-path-workload";
const BASE = "base-sha";
const HEAD = "head-sha";
const RANGE: GateRange = { base: BASE, head: HEAD };
const OVERLAY = '{"features":{}}';
const CLEAN_TEMPLATE = "kind: Deployment\nreplicas: 1\n";
const GOLDEN_NAME = "golden-path-workload-safety-defaults.golden.yaml";
const CHART_SPEC_TEXT = `describe("golden-path-workload", () => { expect(golden).toMatch("${GOLDEN_NAME}"); });`;
const OTHER_SPEC_TEXT = 'describe("kore-workload-defaults", () => {});';

const TEMPLATE = `${CHART}/templates/workload.yaml`;
const VALUES = `${CHART}/values.yaml`;
const CHART_GOLDEN = `tools/kore/integration/config/fixtures/${GOLDEN_NAME}`;
const CHART_SPEC =
  "tools/kore/integration/config/golden-path-safety-defaults-chart.spec.ts";
const OTHER_SPEC =
  "tools/kore/integration/config/kore-workload-defaults-chart.spec.ts";

function edited(path: string): GateFile {
  return { path, previousPath: path, change: "modified", modeChanged: false };
}

function inputs(overrides: Partial<RefusalDeps> = {}): RefusalDeps {
  return {
    templatesAt: vi.fn(() => [CLEAN_TEMPLATE]),
    overlaysAt: vi.fn(() => [OVERLAY, OVERLAY]),
    specAt: vi.fn(() => CHART_SPEC_TEXT),
    ...overrides,
  };
}

function refusalFor(files: GateFile[], deps: RefusalDeps = inputs()) {
  return refusalOf(files, CHART, RANGE, deps);
}

beforeEach(() => {
  vi.mocked(strictFeaturesOf).mockImplementation((text) =>
    text === undefined ? null : {},
  );
});

describe("the flag-gate passes a content edit that it can compare", () => {
  it.each([TEMPLATE, VALUES])(
    "lets an edit of %s through when the templates and overlays read",
    (path) => {
      expect(refusalFor([edited(path)])).toBeNull();
    },
  );

  it("lets a spec of this chart through, when its text names the chart in double quotes", () => {
    expect(refusalFor([edited(CHART_SPEC)])).toBeNull();
  });

  it("lets a golden through when a changed spec of this chart names the golden", () => {
    expect(refusalFor([edited(CHART_SPEC), edited(CHART_GOLDEN)])).toBeNull();
  });
});

describe("the flag-gate refuses an integration spec that does not name its chart", () => {
  it("refuses a spec whose text does not name the chart, and names the spec", () => {
    const deps = inputs({ specAt: vi.fn(() => OTHER_SPEC_TEXT) });
    const reason = refusalFor([edited(CHART_SPEC)], deps);
    expect(reason).toContain(CHART_SPEC);
    expect(reason).toContain("golden-path-workload");
  });

  it("refuses a spec of another chart that is changed alongside this chart's spec", () => {
    const deps = inputs({
      specAt: vi.fn((_commit: string, path: string) =>
        path === OTHER_SPEC ? OTHER_SPEC_TEXT : CHART_SPEC_TEXT,
      ),
    });
    expect(
      refusalFor([edited(CHART_SPEC), edited(OTHER_SPEC)], deps),
    ).toContain(OTHER_SPEC);
  });

  it("reads the spec text at the head commit", () => {
    const specAt = vi.fn(() => CHART_SPEC_TEXT);
    refusalFor([edited(CHART_SPEC)], inputs({ specAt }));
    expect(specAt).toHaveBeenCalledWith(HEAD, CHART_SPEC);
  });

  it("refuses a spec whose name only partly matches the chart", () => {
    const deps = inputs({
      specAt: vi.fn(() => 'describe("golden-path-workload-old", () => {});'),
    });
    expect(refusalFor([edited(CHART_SPEC)], deps)).toContain(CHART_SPEC);
  });
});

describe("the flag-gate refuses a golden that no changed spec of its chart names", () => {
  it("refuses a golden with no changed spec in the change, and names the golden", () => {
    const reason = refusalFor([edited(CHART_GOLDEN)]);
    expect(reason).toContain(CHART_GOLDEN);
    expect(reason).toContain(GOLDEN_NAME);
  });

  it("refuses the golden of another chart when this chart's spec is the only spec changed", () => {
    const otherGolden =
      "tools/kore/integration/config/fixtures/kore-workload-defaults-safety.golden.yaml";
    const reason = refusalFor([edited(CHART_SPEC), edited(otherGolden)]);
    expect(reason).toContain(otherGolden);
  });

  it("refuses a golden whose changed spec does not name it", () => {
    const deps = inputs({
      specAt: vi.fn(() => 'describe("golden-path-workload", () => {});'),
    });
    expect(
      refusalFor([edited(CHART_SPEC), edited(CHART_GOLDEN)], deps),
    ).toContain(CHART_GOLDEN);
  });

  it("refuses a golden when the spec that names it does not name the chart", () => {
    const deps = inputs({
      specAt: vi.fn(() => `expect(golden).toMatch("${GOLDEN_NAME}");`),
    });
    expect(
      refusalFor([edited(CHART_SPEC), edited(CHART_GOLDEN)], deps),
    ).toContain(CHART_SPEC);
  });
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

  it("refuses an overlay that is JSON but not an object, such as an array", () => {
    vi.mocked(strictFeaturesOf).mockImplementation((text) =>
      text === "[]" ? null : {},
    );
    const deps = inputs({
      overlaysAt: vi.fn((commit: string) =>
        commit === HEAD ? [OVERLAY, "[]"] : [OVERLAY],
      ),
    });
    expect(refusalFor([edited(VALUES)], deps)).toContain(HEAD);
  });
});
