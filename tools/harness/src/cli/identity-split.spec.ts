import { describe, expect, it, vi } from "vitest";
import type { IdentityContext, IdentityEntry } from "./identity-check.js";
import { ChartLinkError, exitedWithFailure } from "./identity-helm.js";
import {
  CHART_FIXTURES,
  IdentityChartSplit,
  TAGGED_TOGGLES,
  type ChartFixtures,
} from "./identity-split.js";

const base = "a".repeat(40);
const head = "b".repeat(40);
const FIXTURES: ChartFixtures = new Map([
  [
    "infra/charts/app",
    [
      ["--set", "service=auth"],
      ["--set", "service=web"],
    ],
  ],
]);
const ZERO = "0".repeat(40);
const CHART = "infra/charts/app/";

type Tree = Record<string, string>;

function entry(
  path: string,
  status: "A" | "D" | "M",
  modes: [string, string] = ["100644", "100644"],
): IdentityEntry {
  return {
    path,
    beforeMode: status === "A" ? "000000" : modes[0],
    afterMode: status === "D" ? "000000" : modes[1],
    before: status === "A" ? ZERO : "c".repeat(40),
    after: status === "D" ? ZERO : "d".repeat(40),
    status,
  };
}

const chart = (templates: Tree): Tree => ({
  [`${CHART}Chart.yaml`]: "name: app\n",
  [`${CHART}values.yaml`]: "service: x\n",
  ...Object.fromEntries(
    Object.entries(templates).map(([name, text]) => [`${CHART}${name}`, text]),
  ),
});

function helm(trees: { base: Tree; head: Tree }) {
  return vi.fn(
    (commit: string, root: string, values: readonly string[]): string => {
      const tree = commit === base ? trees.base : trees.head;
      if (tree[`${root}Chart.yaml`] === undefined) {
        throw Object.assign(
          new Error("helm template failed (exit 1): Chart.yaml missing"),
          { exitStatus: 1 },
        );
      }
      const templates = Object.keys(tree)
        .filter((path) => path.startsWith(`${root}templates/`))
        .sort();
      return `${templates
        .map(
          (path) =>
            `---\n# Source: app/${path.slice(root.length)}\n${tree[path] ?? ""}`,
        )
        .join("")}values ${values.join(" ")}\n`;
    },
  );
}

const unrenderable = (error: unknown) =>
  exitedWithFailure(error) || error instanceof ChartLinkError;

function prover(trees: { base: Tree; head: Tree }) {
  const renderChart = helm(trees);
  const context: IdentityContext = {
    base,
    head,
    readBlob: () => "",
  };
  const split = new IdentityChartSplit({ renderChart }, FIXTURES, unrenderable);
  return { renderChart, context, split };
}

describe("IdentityChartSplit proves a template change quiet when the renders match", () => {
  it("proves a template split identical when every fixture renders the same bytes", () => {
    const { split, context } = prover({
      base: chart({ "templates/ingress.yaml": "cert\n---\ningress\n" }),
      head: chart({
        "templates/certificate.yaml": "cert\n",
        "templates/ingress.yaml": "ingress\n",
      }),
    });
    const proven = split.proven(
      [
        entry(`${CHART}templates/ingress.yaml`, "M"),
        entry(`${CHART}templates/certificate.yaml`, "A"),
      ],
      context,
    );
    expect([...proven].sort()).toEqual([
      `${CHART}templates/certificate.yaml`,
      `${CHART}templates/ingress.yaml`,
    ]);
  });

  it("proves a rename inside one chart's templates/ quiet when both paths render the same", () => {
    const { split, context } = prover({
      base: chart({ "templates/old.yaml": "same\n" }),
      head: chart({ "templates/new.yaml": "same\n" }),
    });
    const proven = split.proven(
      [
        entry(`${CHART}templates/old.yaml`, "D"),
        entry(`${CHART}templates/new.yaml`, "A"),
      ],
      context,
    );
    expect(proven.size).toBe(2);
  });

  it("renders the chart at both commits once per fixture, with that fixture's values", () => {
    const { split, context, renderChart } = prover({
      base: chart({ "templates/ingress.yaml": "same\n" }),
      head: chart({ "templates/ingress.yaml": "same\n" }),
    });
    split.proven([entry(`${CHART}templates/ingress.yaml`, "M")], context);
    const readBlob = expect.any(Function);
    expect(renderChart.mock.calls).toEqual([
      [base, CHART, ["--set", "service=auth"], readBlob],
      [head, CHART, ["--set", "service=auth"], readBlob],
      [base, CHART, ["--set", "service=web"], readBlob],
      [head, CHART, ["--set", "service=web"], readBlob],
    ]);
  });
});

describe("IdentityChartSplit refuses a render or a file beside the templates", () => {
  it("proves nothing when one field of the render differs", () => {
    const { split, context } = prover({
      base: chart({ "templates/ingress.yaml": "replicas: 2\n" }),
      head: chart({ "templates/ingress.yaml": "replicas: 3\n" }),
    });
    expect(
      split.proven([entry(`${CHART}templates/ingress.yaml`, "M")], context)
        .size,
    ).toBe(0);
  });

  it("proves nothing when a values file changes beside the templates", () => {
    const { split, context } = prover({
      base: chart({ "templates/ingress.yaml": "same\n" }),
      head: chart({ "templates/ingress.yaml": "same\n" }),
    });
    expect(
      split.proven(
        [
          entry(`${CHART}templates/ingress.yaml`, "M"),
          entry(`${CHART}values.yaml`, "M"),
        ],
        context,
      ).size,
    ).toBe(0);
  });
});

describe("IdentityChartSplit refuses a change it cannot place in one chart", () => {
  it("proves nothing and renders nothing for a chart without fixtures", () => {
    const renderChart = helm({
      base: chart({ "templates/ingress.yaml": "same\n" }),
      head: chart({ "templates/ingress.yaml": "same\n" }),
    });
    const split = new IdentityChartSplit(
      { renderChart },
      new Map(),
      unrenderable,
    );
    const context: IdentityContext = { base, head, readBlob: () => "" };
    expect(
      split.proven([entry(`${CHART}templates/ingress.yaml`, "M")], context)
        .size,
    ).toBe(0);
    expect(renderChart).not.toHaveBeenCalled();
  });

  it("proves nothing when a template moves from one chart to another", () => {
    const trees = {
      base: {
        ...chart({ "templates/ingress.yaml": "same\n" }),
        "infra/charts/other/Chart.yaml": "name: other\n",
      },
      head: chart({}),
    };
    const { split, context } = prover(trees);
    expect(
      split.proven(
        [
          entry(`${CHART}templates/ingress.yaml`, "D"),
          entry("infra/charts/other/templates/ingress.yaml", "A"),
        ],
        context,
      ).size,
    ).toBe(0);
  });

  it("proves nothing when the chart is missing at one commit", () => {
    const { split, context } = prover({
      base: {},
      head: chart({ "templates/ingress.yaml": "same\n" }),
    });
    expect(
      split.proven([entry(`${CHART}templates/ingress.yaml`, "A")], context)
        .size,
    ).toBe(0);
  });
});

describe("IdentityChartSplit fails closed on helm errors and unsupported entries", () => {
  it("proves nothing when helm fails to render either side", () => {
    const renderChart = vi.fn(() => {
      throw Object.assign(new Error("helm template failed (exit 1)"), {
        exitStatus: 1,
      });
    });
    const split = new IdentityChartSplit(
      { renderChart },
      FIXTURES,
      unrenderable,
    );
    const context: IdentityContext = { base, head, readBlob: () => "" };
    expect(
      split.proven([entry(`${CHART}templates/ingress.yaml`, "M")], context)
        .size,
    ).toBe(0);
  });

  it("rethrows an error that is not a helm failure, so a bug in the renderer is not hidden", () => {
    const renderChart = vi.fn(() => {
      throw new TypeError("Cannot read properties of undefined");
    });
    const split = new IdentityChartSplit(
      { renderChart },
      FIXTURES,
      unrenderable,
    );
    const context: IdentityContext = { base, head, readBlob: () => "" };
    expect(() =>
      split.proven([entry(`${CHART}templates/ingress.yaml`, "M")], context),
    ).toThrow(TypeError);
  });

  it("proves nothing when a link sits inside the chart beside the templates", () => {
    const renderChart = vi.fn(() => {
      throw new ChartLinkError("infra/charts/app/values.yaml is a link");
    });
    const split = new IdentityChartSplit(
      { renderChart },
      FIXTURES,
      unrenderable,
    );
    const context: IdentityContext = { base, head, readBlob: () => "" };
    expect(
      split.proven([entry(`${CHART}templates/ingress.yaml`, "M")], context)
        .size,
    ).toBe(0);
  });

  it("proves nothing for a link or submodule entry", () => {
    const { split, context } = prover({
      base: chart({ "templates/ingress.yaml": "same\n" }),
      head: chart({ "templates/ingress.yaml": "same\n" }),
    });
    expect(
      split.proven(
        [entry(`${CHART}templates/ingress.yaml`, "M", ["120000", "120000"])],
        context,
      ).size,
    ).toBe(0);
  });

  it("proves nothing for a path outside templates/ or an empty diff", () => {
    const { split, context } = prover({
      base: chart({ "templates/ingress.yaml": "same\n" }),
      head: chart({ "templates/ingress.yaml": "same\n" }),
    });
    expect(split.proven([entry(`${CHART}Chart.yaml`, "M")], context).size).toBe(
      0,
    );
    expect(split.proven([], context).size).toBe(0);
  });
});

describe("the identity fixtures render the migration job on, so an edit of its template shows", () => {
  it("includes a golden-path-workload fixture whose render turns the migration job on", () => {
    const fixtures =
      CHART_FIXTURES.get("infra/charts/golden-path-workload") ?? [];
    expect(
      fixtures.some((args) => args.includes("migration.enabled=true")),
    ).toBe(true);
  });
});

describe("each chart toggle is paired with the chart value that its flag sets", () => {
  it("pairs each flag with the chart value that its toggle sets", () => {
    const pairs = Object.fromEntries(
      TAGGED_TOGGLES.map(({ flag, args }) => [flag, args[1]?.split("=")[0]]),
    );
    expect(pairs).toEqual({
      "golden-path-signin": "signin.enabled",
      "golden-path-safety-defaults": "safetyDefaults",
      "autoscaling-defaults": "autoscaling.enabled",
      "golden-path-service-identity": "serviceIdentity",
    });
  });
});
