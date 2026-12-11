import { beforeEach, describe, expect, it, vi } from "vitest";
import { refusalOf, type GateFile, type GateRange } from "./flag-gate.js";
import {
  RenderFailedError,
  renderCompare,
  type RenderCompareDeps,
  type RenderTable,
} from "./render-compare.js";
import { strictFeaturesOf } from "./overlay-features.js";

vi.mock("./flag-gate.js", () => ({ refusalOf: vi.fn() }));
vi.mock("./overlay-features.js", () => ({ strictFeaturesOf: vi.fn() }));

const CHART = "infra/charts/golden-path-workload";
const BASE = "base-sha";
const HEAD = "head-sha";
const RANGE: GateRange = { base: BASE, head: HEAD };
const OVERLAY = '{"features":{}}';
const MIGRATION = `${CHART}/templates/migration.yaml`;

const SIGNIN = "signin.enabled=true";
const SAFETY = "safetyDefaults=true";
const AUTOSCALING = "autoscaling.enabled=true";
const SHARED = "ingress.sharedGateway.name=kore-shared";
const SHARED_GATEWAY = ["--set", SHARED];

const TABLE: RenderTable = {
  chart: CHART,
  workload: ["--set", "service=auth"],
  gateways: [["--set", "ingress.issuer=kore-local-ca"], SHARED_GATEWAY],
  toggles: [
    { flag: "golden-path-signin", args: ["--set", SIGNIN] },
    { flag: "golden-path-safety-defaults", args: ["--set", SAFETY] },
  ],
};

function edited(path: string): GateFile {
  return { path, previousPath: path, change: "modified", modeChanged: false };
}

function restartPolicyAt(
  editedWhen: (args: readonly string[]) => boolean,
): (commit: string, args: readonly string[]) => string {
  return (commit, args) =>
    `restartPolicy: ${commit === HEAD && editedWhen(args) ? "Never" : "OnFailure"}\n`;
}

function depsWith(
  renderAt: (commit: string, args: readonly string[]) => string,
  overlays: readonly (string | undefined)[] = [OVERLAY],
): RenderCompareDeps {
  return {
    renderAt: vi.fn(renderAt),
    templatesAt: vi.fn(() => []),
    overlaysAt: vi.fn(() => overlays),
    specAt: vi.fn(() => undefined),
  };
}

function verdictOf(
  editedWhen: (args: readonly string[]) => boolean,
  overlays?: readonly (string | undefined)[],
  table: RenderTable = TABLE,
) {
  const deps = depsWith(restartPolicyAt(editedWhen), overlays);
  return renderCompare([edited(MIGRATION)], table, RANGE, deps);
}

function featuresOf(text: string): Record<string, unknown> {
  const parsed: { features: Record<string, unknown> } = JSON.parse(text);
  return parsed.features;
}

beforeEach(() => {
  vi.mocked(refusalOf).mockReturnValue(null);
  vi.mocked(strictFeaturesOf).mockImplementation((text) =>
    text === undefined ? null : featuresOf(text),
  );
});

describe("the render comparison passes a change that one flag gates", () => {
  it("passes on the toggle whose flag gates the edit, and names that flag", () => {
    const verdict = verdictOf((args) => args.includes(SIGNIN));
    expect(verdict).toEqual({ passes: true, flag: "golden-path-signin" });
  });

  it("passes on the toggle whose flag gates the edit, not on a toggle that another flag gates", () => {
    const verdict = verdictOf((args) => args.includes(SAFETY));
    expect(verdict).toEqual({
      passes: true,
      flag: "golden-path-safety-defaults",
    });
  });
});

describe("the render comparison refuses an ungated edit", () => {
  it("refuses an ungated edit of restartPolicy in the migration template", () => {
    const verdict = verdictOf(() => true);
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining("No flag-tagged toggle gates this change."),
    );
  });

  it("refuses when the renders with the flag off differ at one gateway shape only", () => {
    const verdict = verdictOf((args) => args.includes(SHARED));
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining(`at gateway ${SHARED_GATEWAY.join(" ")}`),
    );
  });

  it("refuses a flag whose flag-off renders differ when another toggle is on", () => {
    const verdict = verdictOf(
      (args) => args.includes(SAFETY) || args.includes(SIGNIN),
    );
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining("with golden-path-signin off"),
    );
  });

  it("refuses a flag whose on render is identical at base and head, so it does not tie the change", () => {
    const verdict = verdictOf(() => false);
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining("not tied to golden-path-signin"),
    );
  });
});

describe("the render comparison refuses a flag that an overlay does not set off", () => {
  it.each([
    ["sets it on", '{"features":{"golden-path-signin":true}}'],
    [
      "sets it to a value that is not a boolean",
      '{"features":{"golden-path-signin":"yes"}}',
    ],
    ["cannot be read", undefined],
  ])("refuses a flag when an overlay %s", (_, text) => {
    const verdict = verdictOf((args) => args.includes(SIGNIN), [text]);
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining("golden-path-signin is not off in every overlay"),
    );
  });

  it("refuses a toggle that the local overlay sets on, even when its renders gate the change", () => {
    const table: RenderTable = {
      ...TABLE,
      toggles: [{ flag: "autoscaling-defaults", args: ["--set", AUTOSCALING] }],
    };
    const verdict = verdictOf(
      (args) => args.includes(AUTOSCALING),
      ['{"features":{"autoscaling-defaults":true}}'],
      table,
    );
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining(
        "autoscaling-defaults is not off in every overlay",
      ),
    );
  });

  it("passes a flag that an overlay sets to false", () => {
    const verdict = verdictOf(
      (args) => args.includes(SIGNIN),
      ['{"features":{"golden-path-signin":false}}'],
    );
    expect(verdict).toEqual({ passes: true, flag: "golden-path-signin" });
  });
});

describe("the render comparison refuses a render it cannot compare", () => {
  it("refuses when the chart does not render at the head, and names the commit", () => {
    const deps = depsWith((commit) => {
      if (commit === HEAD) {
        throw new RenderFailedError("template: undefined value");
      }
      return "restartPolicy: OnFailure\n";
    });
    const verdict = renderCompare([edited(MIGRATION)], TABLE, RANGE, deps);
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining(`does not render at ${HEAD}`),
    );
  });

  it("rethrows an error that is not a render failure, so a bug in the renderer is not hidden", () => {
    const deps = depsWith(() => {
      throw new TypeError("renderer bug");
    });
    expect(() =>
      renderCompare([edited(MIGRATION)], TABLE, RANGE, deps),
    ).toThrow("renderer bug");
  });

  it("refuses a toggle with no flag name, so no flag can be tied to the change", () => {
    const table: RenderTable = {
      ...TABLE,
      toggles: [{ flag: "", args: ["--set", SIGNIN] }],
    };
    const verdict = verdictOf(() => true, undefined, table);
    expect(verdict).toHaveProperty(
      "reason",
      expect.stringContaining("has no flag name"),
    );
  });
});

describe("the render comparison refuses what the gate refuses, and renders nothing", () => {
  it("returns the gate's reason and does not render", () => {
    vi.mocked(refusalOf).mockReturnValue("a template uses lookup");
    const renderAt = vi.fn(restartPolicyAt(() => true));
    const verdict = renderCompare(
      [edited(MIGRATION)],
      TABLE,
      RANGE,
      depsWith(renderAt),
    );
    expect(verdict).toEqual({
      passes: false,
      reason: "a template uses lookup",
    });
    expect(renderAt).not.toHaveBeenCalled();
  });
});
