import { expect, it, vi } from "vitest";
import { IdentityHelmComparer } from "./identity-helm.js";

const base = "a".repeat(40);
const head = "b".repeat(40);
const context = (readBlob: (id: string) => string) => ({
  base,
  head,
  readBlob,
});
const change = {
  path: "charts/app/templates/cm.yaml",
  before: "c".repeat(40),
  after: "d".repeat(40),
};

it.each([
  ["charts/app/templates/cm.yaml", "helm"],
  ["templates/_helpers.tpl", "helm"],
  ["charts/app/values.yaml", null],
  ["src/templates.ts", null],
])("reports the language of %s", (path, language) => {
  expect(
    new IdentityHelmComparer(
      vi.fn(),
      { materialize: vi.fn() },
      vi.fn(),
    ).language(path),
  ).toBe(language);
});

const chartListing = `100644 blob ${"e".repeat(40)}\tcharts/app/Chart.yaml\x00100644 blob ${"f".repeat(40)}\tcharts/app/templates/cm.yaml\0`;

function setup(rendered: [string, string]) {
  const dispose = vi.fn();
  const materialize = vi.fn(() => ({ dir: "/tmp/chart", dispose }));
  const parsed = [...rendered];
  const runner = vi.fn((command: string, args: string[]) => {
    if (command === "helm") {
      return "rendered";
    }
    if (command === "yq") {
      return parsed.shift() ?? "";
    }
    if (args.includes("--name-only")) {
      return args.at(-1) === "charts/app/Chart.yaml"
        ? "charts/app/Chart.yaml\x00"
        : "";
    }
    return chartListing;
  });
  return { dispose, materialize, runner };
}

it.each([
  ['{"manifest":"a1","embedded":[]}\n', null],
  ['{"manifest":"a2","embedded":[]}\n', "rendered chart values differ"],
])(
  "compares the parsed helm template output of both commits",
  (second, reason) => {
    const { materialize, runner, dispose } = setup([
      '{"manifest":"a1","embedded":[]}\n',
      second,
    ]);
    const comparer = new IdentityHelmComparer(runner, { materialize }, vi.fn());
    expect(
      comparer.compare(
        change,
        context(() => "x"),
      ),
    ).toBe(reason);
    expect(materialize).toHaveBeenCalledWith([
      { path: "Chart.yaml", content: "x" },
      { path: "templates/cm.yaml", content: "x" },
    ]);
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(runner.mock.calls.filter(([c]) => c === "helm")).toHaveLength(2);
  },
);

it("compares the blobs without materializing a chart when Chart.yaml is absent", () => {
  const runner = vi.fn(() => "");
  const materialize = vi.fn();
  const scan = vi
    .fn()
    .mockReturnValueOnce({ lines: [1] })
    .mockReturnValueOnce(undefined);
  const comparer = new IdentityHelmComparer(runner, { materialize }, scan);
  const readBlob = vi
    .fn()
    .mockReturnValueOnce("# note\nx: 1\n")
    .mockReturnValueOnce("x: 1\n");
  expect(comparer.compare(change, context(readBlob))).toBeNull();
  expect(materialize).not.toHaveBeenCalled();
});

it.each([
  [
    Object.assign(new Error("required value missing"), { exitStatus: 1 }),
    null,
    2,
  ],
  [new Error("helm is not installed"), "helm is not installed", 1],
])("disposes of chart workspaces after %s", (failure, error, disposed) => {
  const dispose = vi.fn();
  const runner = vi.fn((command: string) => {
    if (command === "helm") {
      throw failure;
    }
    return chartListing;
  });
  const comparer = new IdentityHelmComparer(
    runner,
    {
      materialize: vi.fn(() => ({ dir: "/tmp/x", dispose })),
    },
    vi.fn(),
  );
  const compare = () =>
    comparer.compare(change, context(vi.fn(() => "x: 1\n")));
  if (error === null) {
    expect(compare()).toBeNull();
  } else {
    expect(compare).toThrow(error);
  }
  expect(dispose).toHaveBeenCalledTimes(disposed);
});

it("renders a chart with each layer as a values file in its workspace, ahead of the set arguments", () => {
  const { materialize, runner } = setup(["", ""]);
  const comparer = new IdentityHelmComparer(runner, { materialize }, vi.fn());
  const out = comparer.renderChart(
    base,
    "charts/app/",
    ["--set", "features.x-flag=true"],
    vi.fn(() => "x: 1\n"),
    {
      release: { name: "app", namespace: "apps" },
      layers: ["values-alerts.yaml"],
    },
  );
  const args = runner.mock.calls.find(([command]) => command === "helm")?.[1];
  expect(out).toBe("rendered");
  expect(args?.[args.indexOf("--values") + 1]).toBe(
    "/tmp/chart/values-alerts.yaml",
  );
  expect(args?.indexOf("--values")).toBeLessThan(args?.indexOf("--set") ?? 0);
});

it("removes a chart's workspace after the render, even when the chart has no layers", () => {
  const { materialize, runner, dispose } = setup(["", ""]);
  const comparer = new IdentityHelmComparer(runner, { materialize }, vi.fn());
  comparer.renderChart(
    base,
    "charts/app/",
    [],
    vi.fn(() => "x: 1\n"),
  );
  expect(dispose).toHaveBeenCalledTimes(1);
});

it("renders a release the way kore installs it: its name, its namespace and its CRDs", () => {
  const { materialize, runner } = setup(["", ""]);
  const comparer = new IdentityHelmComparer(runner, { materialize }, vi.fn());
  comparer.renderChart(
    base,
    "charts/app/",
    ["--set", "features.x-flag=true"],
    vi.fn(() => "x: 1\n"),
    { release: { name: "app", namespace: "apps" }, layers: [] },
  );
  const args = runner.mock.calls.find(([command]) => command === "helm")?.[1];
  expect(args).toEqual([
    "template",
    "app",
    "/tmp/chart",
    "--namespace",
    "apps",
    "--include-crds",
    "--set",
    "features.x-flag=true",
  ]);
});
