import { describe, expect, it, vi } from "vitest";
import { diskChartMaterializer } from "./identity-helm.js";
import { runIdentityCommand } from "./identity-command.js";
import { PROBE_TEMPLATE, probeOf } from "./identity-values-probe.js";

const CHART = "apiVersion: v2\nname: probe-chart\nversion: 0.1.0\n";
const probe = probeOf(diskChartMaterializer, runIdentityCommand);
const rendered = (values: string, layer?: string) =>
  probe(
    layer === undefined
      ? { chartYaml: CHART, values }
      : { chartYaml: CHART, values, layer },
  );
const BASE = '{"tracing":{"samplingPercentage":10},"disk":{"fill":85}}';
const HEAD_VALUES = '{"tracing":{"samplingPercentage":10}}';
const LAYER = '{"disk":{"fill":85}}';

describe("probeOf prints every value that helm gives the templates, with its Go type", () => {
  it("prints the same bytes when a layer carries the keys that the chart values lost", () => {
    expect(rendered(HEAD_VALUES, LAYER)).toBe(rendered(BASE));
    expect(rendered(BASE)).toContain("float64=85");
  });

  it.each([
    ["a changed number", '{"disk":{"fill":70}}'],
    ["a number turned into a string", '{"disk":{"fill":"85"}}'],
    ["a dropped key", "{}"],
    ["an added key", '{"disk":{"fill":85,"extra":1}}'],
  ])("prints other bytes for %s", (_name, layer) => {
    expect(rendered(HEAD_VALUES, layer)).not.toBe(rendered(BASE));
  });

  it("fails when helm cannot read the layer", () => {
    expect(() => rendered(HEAD_VALUES, "disk: [")).toThrow();
  });

  it("fails when helm cannot read the chart", () => {
    expect(() => probe({ chartYaml: "name: [", values: BASE })).toThrow();
  });

  it("uses mustToJson, so an error cannot print an empty string that compares equal", () => {
    expect(PROBE_TEMPLATE).toContain("mustToJson");
    expect(PROBE_TEMPLATE).not.toMatch(/[^t]toJson/u);
  });

  it("writes the probe, the chart files and the layer into one throwaway chart, then removes it", () => {
    const dispose = vi.fn();
    const materialize = vi.fn(() => ({ dir: "workdir", dispose }));
    const run = vi.fn(() => "out");
    const output = probeOf(
      { materialize },
      run,
    )({ chartYaml: CHART, values: BASE, layer: LAYER });
    expect(output).toBe("out");
    expect(materialize).toHaveBeenCalledWith([
      { path: "Chart.yaml", content: CHART },
      { path: "values.yaml", content: BASE },
      { path: "templates/p.yaml", content: PROBE_TEMPLATE },
      { path: "layer.yaml", content: LAYER },
    ]);
    expect(run).toHaveBeenCalledWith("helm", [
      "template",
      "identity-probe",
      "workdir",
      "--values",
      "workdir/layer.yaml",
    ]);
    expect(dispose).toHaveBeenCalled();
  });
});
