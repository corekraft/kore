import { describe, expect, test } from "vitest";
import { plannedGoldenBuild } from "./substrate-render.js";
import { fakeCluster, upRepository } from "./substrate-up-support.js";

const template = "sandbox-0123456789ab";
const kubeContext = "k3d-kore-local";

describe("plannedGoldenBuild", () => {
  test("renders the template and its namespaces, and plans a build when no marker holds the template", async () => {
    const cluster = fakeCluster();

    const planned = await plannedGoldenBuild(upRepository("local"), {
      runner: cluster.runner,
      kubeContext,
    });

    expect(planned.rendered).toEqual({
      templateName: template,
      namespaces: {
        cron: "ate-system",
        ledger: "agent-runtime-substrate-setup",
      },
    });
    expect(planned.needed).toBe(true);
  });

  test("plans no build when the marker already holds the rendered template", async () => {
    const cluster = fakeCluster({ markerTemplate: template });

    const planned = await plannedGoldenBuild(upRepository("local"), {
      runner: cluster.runner,
      kubeContext,
    });

    expect(planned.rendered.templateName).toBe(template);
    expect(planned.needed).toBe(false);
  });
});
