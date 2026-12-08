import { describe, expect, it, vi } from "vitest";
import type { ChartFile } from "./identity-helm.js";
import { valuesRenderOf } from "./identity-values.js";

const root = "infra/x/";
const commit = "c".repeat(40);

function setup() {
  const renderChart = vi.fn(
    (
      _commit: string,
      _root: string,
      _values: readonly string[],
      _readBlob: (id: string) => string,
      _layers?: readonly string[],
    ) => "rendered",
  );
  const files: ChartFile[] = [
    { path: "Chart.yaml", content: "name: x\n" },
    { path: "templates/a.yaml", content: "A" },
    { path: "templates/b.yaml", content: "B" },
  ];
  const chartFiles = vi.fn(
    (_commit: string, _root: string, _readBlob: (id: string) => string) =>
      files,
  );
  const gatingFlags = vi.fn((_templates: string) => ["x-flag"]);
  const readBlob = vi.fn((_id: string) => "");
  const render = valuesRenderOf({ renderChart, chartFiles }, gatingFlags);
  return { render, renderChart, chartFiles, gatingFlags, readBlob };
}

describe("valuesRenderOf renders a chart with its catalog values as layers", () => {
  it("hands the chart its set arguments and its layers as separate inputs", () => {
    const { render, renderChart, readBlob } = setup();
    const out = render.renderLayers(
      commit,
      root,
      ["values-alerts.yaml"],
      ["--set", "features.x-flag=true"],
      readBlob,
    );
    expect(out).toBe("rendered");
    expect(renderChart).toHaveBeenCalledWith(
      commit,
      root,
      ["--set", "features.x-flag=true"],
      readBlob,
      ["values-alerts.yaml"],
    );
  });

  it("hands the chart no layers when the catalog names none", () => {
    const { render, renderChart, readBlob } = setup();
    render.renderLayers(commit, root, [], [], readBlob);
    expect(renderChart).toHaveBeenCalledWith(commit, root, [], readBlob, []);
  });
});

describe("valuesRenderOf lists the feature flags a chart's templates read", () => {
  it("reads the flags from the chart's templates only, joined in path order", () => {
    const { render, gatingFlags, readBlob } = setup();
    expect(render.templateFlags(commit, root, readBlob)).toEqual(["x-flag"]);
    expect(gatingFlags).toHaveBeenCalledWith("A\nB");
  });
});
