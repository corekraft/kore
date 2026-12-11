import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  flagGate,
  RenderFailedError,
  type GateDeps,
  type GateFile,
  type GateTable,
} from "./flag-gate.js";
import { featuresOf } from "./overlay-features.js";

vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn() }));

const BASE = "base-sha";
const HEAD = "head-sha";
const OFF = "overlay-off";
const ON = "overlay-on";

const TABLE: GateTable = {
  chart: "infra/charts/app",
  workload: ["--set", "service=auth"],
  gateways: [
    ["--set", "ingress.issuer=own"],
    ["--set", "ingress.sharedGateway.name=shared"],
  ],
  toggles: [
    {
      flag: "golden-path-safety-defaults",
      args: ["--set", "safetyDefaults=true"],
    },
    {
      flag: "golden-path-service-identity",
      args: ["--set", "serviceIdentity=true"],
    },
  ],
};

const TEMPLATE = "infra/charts/app/templates/workload.yaml";
const MIGRATION = "infra/charts/app/templates/migration.yaml";
const GRACE_VALUES = "infra/charts/app/values.yaml";
const GRACE_GOLDEN =
  "tools/kore/integration/config/fixtures/golden-path-workload-safety-defaults.golden.yaml";
const GRACE_SPEC =
  "tools/kore/integration/config/golden-path-safety-defaults-chart.spec.ts";

const safetyOn = (args: readonly string[]) =>
  args.includes("safetyDefaults=true");

function edited(path: string): GateFile {
  return { path, previousPath: path, change: "modified", modeChanged: false };
}

function world(
  changed: (args: readonly string[]) => boolean,
  overrides: Partial<GateDeps> = {},
): GateDeps {
  return {
    renderAt: vi.fn((commit: string, args: readonly string[]) => {
      const text = args.join(" ");
      return commit === HEAD && changed(args) ? `${text} (changed)` : text;
    }),
    templatesAt: vi.fn(() => ["kind: Deployment\nreplicas: 1\n"]),
    overlaysAt: vi.fn(() => [OFF, OFF]),
    ...overrides,
  };
}

function gate(files: GateFile[], deps: GateDeps, table: GateTable = TABLE) {
  return flagGate(files, table, { base: BASE, head: HEAD }, deps);
}

function reasonOf(verdict: ReturnType<typeof gate>): string {
  return verdict.passes ? "" : verdict.reason;
}

beforeEach(() => {
  vi.mocked(featuresOf).mockImplementation((text) => {
    if (text === undefined) {
      return null;
    }
    return text === ON ? { "golden-path-safety-defaults": true } : {};
  });
});

describe("the flag-gate passes a change that one flag-tagged toggle gates", () => {
  it("passes the grace period edit of the safety defaults, tagged with its flag", () => {
    const deps = world(safetyOn);
    const verdict = gate(
      [edited(GRACE_VALUES), edited(GRACE_GOLDEN), edited(GRACE_SPEC)],
      deps,
    );
    expect(verdict).toEqual({
      passes: true,
      flag: "golden-path-safety-defaults",
    });
  });

  it("compares the renders with the flag off at both gateway shapes, with every other toggle on", () => {
    const deps = world(safetyOn);
    gate([edited(GRACE_VALUES)], deps);
    const offArgs = vi
      .mocked(deps.renderAt)
      .mock.calls.filter(([, args]) => !safetyOn(args))
      .map(([, args]) => args.join(" "));
    expect(offArgs).toContain(
      "--set service=auth --set ingress.issuer=own --set serviceIdentity=true",
    );
    expect(offArgs).toContain(
      "--set service=auth --set ingress.sharedGateway.name=shared --set serviceIdentity=true",
    );
  });
});

describe("the flag-gate refuses a change that no flag-tagged toggle gates", () => {
  it("refuses an ungated restartPolicy edit in templates/migration.yaml, because no render with a flag on differs", () => {
    const verdict = gate(
      [edited(MIGRATION)],
      world(() => false),
    );
    expect(reasonOf(verdict)).toContain(
      "No flag-tagged toggle gates this change",
    );
    expect(reasonOf(verdict)).toContain(
      "is not tied to golden-path-safety-defaults",
    );
  });

  it("refuses a change whose renders differ with every flag off, so it acts without its flag", () => {
    const verdict = gate(
      [edited(TEMPLATE)],
      world(() => true),
    );
    expect(reasonOf(verdict)).toContain("acts without its flag");
  });

  it("refuses a change whose render differs only with every toggle off, so the flag is not what gates it", () => {
    const verdict = gate(
      [edited(TEMPLATE)],
      world((args) => args.length === 4 || safetyOn(args)),
    );
    expect(verdict.passes).toBe(false);
    expect(reasonOf(verdict)).toContain("with golden-path-safety-defaults off");
  });
});

describe("the flag-gate refuses a file outside the chart's templates, values and integration tests", () => {
  it.each([
    "tools/kore/src/platform/golden-path-delivery.ts",
    "infra/charts/app/values.schema.json",
    "infra/charts/app/Chart.yaml",
    "infra/charts/app/crds/workload.yaml",
    "infra/charts/other/templates/workload.yaml",
  ])("refuses an edit of %s and names it", (path) => {
    const verdict = gate([edited(path)], world(safetyOn));
    expect(reasonOf(verdict)).toContain(path);
  });

  it("refuses a change that names no file, and says so", () => {
    const verdict = gate([], world(safetyOn));
    expect(reasonOf(verdict)).toContain("names no file");
  });

  it.each([
    ["a deleted file", { change: "deleted" as const }],
    ["a renamed file", { change: "renamed" as const }],
    ["a copied file", { change: "copied" as const }],
    ["a mode change", { modeChanged: true }],
  ])("refuses %s", (_name, override) => {
    const file: GateFile = { ...edited(TEMPLATE), ...override };
    expect(gate([file], world(safetyOn)).passes).toBe(false);
  });
});

describe("the flag-gate refuses when the renders, the overlays or the templates cannot be compared", () => {
  it("refuses when the chart does not render at the head, and names the commit and the failure", () => {
    const deps = world(() => false, {
      renderAt: vi.fn((commit: string, args: readonly string[]) => {
        if (commit === HEAD) {
          throw new RenderFailedError("helm template failed: bad value");
        }
        return args.join(" ");
      }),
    });
    const reason = reasonOf(gate([edited(TEMPLATE)], deps));
    expect(reason).toContain(HEAD);
    expect(reason).toContain("helm template failed");
  });

  it("lets an error that is not a render failure reach the caller", () => {
    const deps = world(() => false, {
      renderAt: vi.fn(() => {
        throw new TypeError("programming error");
      }),
    });
    expect(() => gate([edited(TEMPLATE)], deps)).toThrow(TypeError);
  });

  it("refuses when an overlay cannot be read at the base", () => {
    const deps = world(safetyOn, {
      overlaysAt: vi.fn((commit: string) =>
        commit === BASE ? [undefined] : [OFF],
      ),
    });
    expect(reasonOf(gate([edited(GRACE_VALUES)], deps))).toContain(
      "could not be read",
    );
  });

  it("refuses when an overlay turns the gating flag on at the head", () => {
    const deps = world(safetyOn, {
      overlaysAt: vi.fn((commit: string) => (commit === HEAD ? [ON] : [OFF])),
    });
    const reason = reasonOf(gate([edited(GRACE_VALUES)], deps));
    expect(reason).toContain("golden-path-safety-defaults is on in an overlay");
  });

  it.each([
    ["uses lookup, whose result a render cannot show", 'lookup "v1" "Secret"'],
    [
      "reads .Capabilities, which differs by cluster",
      ".Capabilities.KubeVersion",
    ],
  ])("refuses a template that %s", (_reason, read) => {
    const deps = world(safetyOn, {
      templatesAt: vi.fn(() => [`{{ ${read} }}`]),
    });
    expect(gate([edited(GRACE_VALUES)], deps).passes).toBe(false);
  });
});
