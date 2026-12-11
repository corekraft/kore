import { describe, expect, it, vi } from "vitest";
import {
  flagGate,
  type GateDeps,
  type GateFile,
  type GateTable,
} from "./flag-gate.js";

const BASE = "base-sha";
const HEAD = "head-sha";
const OFF = '{"features":{"golden-path-safety-defaults":false}}';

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

describe("the flag-gate passes a change that one flag-tagged toggle gates", () => {
  it("passes the grace period edit of the safety defaults, tagged with its flag", () => {
    const deps = world((args) => args.includes("safetyDefaults=true"));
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
    const deps = world((args) => args.includes("safetyDefaults=true"));
    gate([edited(GRACE_VALUES)], deps);
    const offRenders = vi
      .mocked(deps.renderAt)
      .mock.calls.filter(([, args]) => !args.includes("safetyDefaults=true"));
    const offArgs = offRenders.map(([, args]) => args.join(" "));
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
    const deps = world(() => false);
    const verdict = gate([edited(MIGRATION)], deps);
    expect(verdict.passes).toBe(false);
    expect(verdict.passes ? "" : verdict.reason).toContain(
      "No flag-tagged toggle gates this change",
    );
  });

  it("refuses a change whose renders differ with every flag off, so it acts without its flag", () => {
    const deps = world(() => true);
    const verdict = gate([edited(TEMPLATE)], deps);
    expect(verdict.passes).toBe(false);
  });

  it("refuses a change whose render differs only at one gateway shape with the flag off", () => {
    const deps = world((args) =>
      args.includes("ingress.sharedGateway.name=shared")
        ? true
        : args.includes("safetyDefaults=true"),
    );
    const verdict = gate([edited(TEMPLATE)], deps);
    expect(verdict.passes).toBe(false);
  });
});

describe("the flag-gate refuses a file outside the chart's templates, values and integration tests", () => {
  it.each([
    "tools/kore/src/platform/golden-path-delivery.ts",
    "infra/charts/app/values.schema.json",
    "infra/charts/app/Chart.yaml",
    "infra/charts/app/crds/workload.yaml",
    "infra/charts/other/templates/workload.yaml",
  ])("refuses an edit of %s", (path) => {
    const verdict = gate(
      [edited(path)],
      world(() => true),
    );
    expect(verdict.passes).toBe(false);
  });

  it("refuses a change that names no chart file at all", () => {
    expect(
      gate(
        [],
        world(() => true),
      ).passes,
    ).toBe(false);
  });

  it.each([
    ["a deleted file", { change: "deleted" as const }],
    ["a renamed file", { change: "renamed" as const }],
    ["a copied file", { change: "copied" as const }],
    ["a mode change", { modeChanged: true }],
  ])("refuses %s", (_name, override) => {
    const file: GateFile = { ...edited(TEMPLATE), ...override };
    expect(
      gate(
        [file],
        world((args) => args.includes("safetyDefaults=true")),
      ).passes,
    ).toBe(false);
  });
});

describe("the flag-gate refuses when the renders, the overlays or the templates cannot be compared", () => {
  it("refuses when the chart does not render at the head, and names the commit", () => {
    const deps = world(() => false, {
      renderAt: vi.fn((commit: string, args: readonly string[]) => {
        if (commit === HEAD) {
          throw new Error("helm template failed: bad value");
        }
        return args.join(" ");
      }),
    });
    const verdict = gate([edited(TEMPLATE)], deps);
    expect(verdict.passes).toBe(false);
    expect(verdict.passes ? "" : verdict.reason).toContain(HEAD);
    expect(verdict.passes ? "" : verdict.reason).toContain(
      "helm template failed",
    );
  });

  it("refuses when an overlay cannot be read at the base", () => {
    const deps = world((args) => args.includes("safetyDefaults=true"), {
      overlaysAt: vi.fn((commit: string) =>
        commit === BASE ? [undefined] : [OFF],
      ),
    });
    expect(gate([edited(GRACE_VALUES)], deps).passes).toBe(false);
  });

  it("refuses when an overlay turns the gating flag on at the head", () => {
    const on = '{"features":{"golden-path-safety-defaults":true}}';
    const deps = world((args) => args.includes("safetyDefaults=true"), {
      overlaysAt: vi.fn((commit: string) => (commit === HEAD ? [on] : [OFF])),
    });
    const verdict = gate([edited(GRACE_VALUES)], deps);
    expect(verdict.passes).toBe(false);
    expect(verdict.passes ? "" : verdict.reason).toContain(
      "golden-path-safety-defaults",
    );
  });

  it("refuses when a template uses lookup, whose result a render cannot show", () => {
    const deps = world((args) => args.includes("safetyDefaults=true"), {
      templatesAt: vi.fn(() => ['{{ lookup "v1" "Secret" "" "x" }}']),
    });
    expect(gate([edited(GRACE_VALUES)], deps).passes).toBe(false);
  });

  it("refuses when a template reads .Capabilities, which differs by cluster", () => {
    const deps = world((args) => args.includes("safetyDefaults=true"), {
      templatesAt: vi.fn(() => ["{{ .Capabilities.KubeVersion }}"]),
    });
    expect(gate([edited(GRACE_VALUES)], deps).passes).toBe(false);
  });
});
