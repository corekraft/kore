import { describe, expect, it, vi } from "vitest";
import { type ChartFile, IdentityHelmComparer } from "./identity-helm.js";
import { gatingFlagsIn } from "./identity-values-render.js";
import { valuesRenderOf } from "./identity-values.js";

const root = "infra/x/";
const commit = "c".repeat(40);
const blobs: Record<string, string> = {
  [`${"1".repeat(40)}`]: "name: x\n",
  [`${"2".repeat(40)}`]: "x=1\n",
  [`${"3".repeat(40)}`]: '{{ index $features "x-flag" }}\n',
};
const listing =
  [
    `100644 blob ${"1".repeat(40)}\tinfra/x/Chart.yaml`,
    `100644 blob ${"2".repeat(40)}\tinfra/x/values-alerts.yaml`,
    `100644 blob ${"3".repeat(40)}\tinfra/x/templates/a.yaml`,
  ].join("\0") + "\0";

function setup() {
  const dispose = vi.fn();
  const materialize = vi.fn((_files: readonly ChartFile[]) => ({
    dir: "/work",
    dispose,
  }));
  const run = vi.fn<(command: string, args: string[]) => string>((command) =>
    command === "git" ? listing : "rendered",
  );
  const readBlob = vi.fn((id: string) => blobs[id] ?? "");
  const comparer = new IdentityHelmComparer(run, { materialize }, vi.fn());
  const render = valuesRenderOf(comparer, gatingFlagsIn);
  return { render, dispose, materialize, run, readBlob };
}

const helmArgs = (run: ReturnType<typeof setup>["run"]) =>
  run.mock.calls.find(([command]) => command === "helm")?.[1] ?? [];

describe("valuesRenderOf renders a chart with its catalog values as layers", () => {
  it("passes each layer as a values file in the chart's workspace, ahead of the set arguments", () => {
    const { render, run, readBlob } = setup();
    const out = render.renderLayers(
      commit,
      root,
      ["values-alerts.yaml"],
      ["--set", "features.x-flag=true"],
      readBlob,
    );
    expect(out).toBe("rendered");
    const args = helmArgs(run);
    expect(args.slice(0, 3)).toEqual(["template", "identity-check", "/work"]);
    expect(args[args.indexOf("--values") + 1]).toBe("/work/values-alerts.yaml");
    expect(args.indexOf("--values")).toBeLessThan(args.indexOf("--set"));
  });

  it("writes the layer's content into the workspace at its path relative to the chart root", () => {
    const { render, materialize, readBlob } = setup();
    render.renderLayers(commit, root, ["values-alerts.yaml"], [], readBlob);
    const files = materialize.mock.calls[0]?.[0] ?? [];
    expect(files).toContainEqual({
      path: "values-alerts.yaml",
      content: "x=1\n",
    });
  });

  it("removes the workspace after the render, even when no layer is given", () => {
    const { render, dispose, readBlob } = setup();
    render.renderLayers(commit, root, [], [], readBlob);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});

describe("valuesRenderOf lists the feature flags a chart's templates read", () => {
  it("reads the flags from the chart's templates only", () => {
    const { render, readBlob } = setup();
    expect(render.templateFlags(commit, root, readBlob)).toEqual(["x-flag"]);
  });
});
