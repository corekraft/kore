import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  nodeCount,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import {
  renderChart,
  rolloutProblems,
  yamlDocuments,
} from "../../src/testing/index.js";

async function baseline(
  repository: Repository,
  component: Component,
): Promise<unknown[]> {
  if (component.kind !== "helm") {
    return [];
  }
  try {
    return await yamlDocuments(await renderChart(repository, component, true));
  } catch {
    console.log(
      `rollout check: no baseline for ${component.name}: the chart does not render without the environment values, so only its new template is checked`,
    );
    return [];
  }
}

test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1")(
  "every workload rendered with the local values can roll out and drain on the declared node count",
  async () => {
    const repository = await loadRepository("local");
    const nodes = nodeCount(repository.environment);
    const charts = repository.catalog.components!.filter(
      (component) => component.kind !== "manifest",
    );
    const problems = (
      await Promise.all(
        charts.map(async (component) => {
          const manifests = await yamlDocuments(
            await renderChart(repository, component),
          );
          const previous = await baseline(repository, component);
          return rolloutProblems(manifests, nodes, previous).map(
            (problem) => `${component.name}: ${problem}`,
          );
        }),
      )
    ).flat();
    assert.deepEqual(problems, []);
  },
  300_000,
);
