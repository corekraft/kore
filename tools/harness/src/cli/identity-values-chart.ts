import type { ChartInstall } from "./identity-helm.js";

export interface ValuesChartRender {
  renderLayers(
    commit: string,
    root: string,
    install: ChartInstall,
    sets: readonly string[],
    readBlob: (id: string) => string,
  ): string;
  templateFlags(
    commit: string,
    root: string,
    readBlob: (id: string) => string,
  ): readonly string[] | undefined;
}

export function valuesRenderOf(
  chart: {
    renderChart(
      commit: string,
      root: string,
      values: readonly string[],
      readBlob: (id: string) => string,
      install?: ChartInstall,
    ): string;
    chartFiles(
      commit: string,
      root: string,
      readBlob: (id: string) => string,
    ): { path: string; content: string }[];
  },
  gatingFlags: (templates: string) => string[] | undefined,
): ValuesChartRender {
  return {
    renderLayers: (commit, root, install, sets, readBlob) =>
      chart.renderChart(commit, root, sets, readBlob, install),
    templateFlags: (commit, root, readBlob) => {
      const files = chart.chartFiles(commit, root, readBlob);
      return files.some((file) => file.path.startsWith("charts/"))
        ? undefined
        : gatingFlags(
            files
              .filter((file) => file.path.startsWith("templates/"))
              .map((file) => file.content)
              .join("\n"),
          );
    },
  };
}
