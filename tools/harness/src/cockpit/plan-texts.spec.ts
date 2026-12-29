import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { nodeFileSystem } from "../runtime/index.js";
import type { PlanBlockInput } from "./plan-block.js";
import { readPlanCatalog, serviceNamesOf } from "./plan-catalog.js";
import { buildSnapshot, SnapshotRefusal } from "./snapshot-builder.js";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const services = await serviceNamesOf(nodeFileSystem, root);
const catalog = await readPlanCatalog(nodeFileSystem, root);
const registered = services.flatMap((service) => {
  const planFile = catalog.get(service);
  return planFile === undefined ? [] : [{ service, planFile }];
});

const HOW_TO_FIX =
  "Reword each named text in the plan: a word that starts with / or a web address that is not an allowed link of https://github.com/corekraft/kore/ is refused, as are a token, a key and a private path or address.";

function refusedIn(plan: PlanBlockInput): string[] {
  try {
    buildSnapshot({ observedAt: "2026-12-16T09:00:00Z", plans: [plan] });
    return [];
  } catch (error) {
    if (!(error instanceof SnapshotRefusal)) {
      throw error;
    }
    return [...error.secretPaths, ...error.schemaProblems].map(
      (each) => `infra/plans/${plan.planFile}: ${each}`,
    );
  }
}

describe("the plan texts of each registered service", () => {
  it("finds a plan for a registered service", () => {
    expect(registered).not.toEqual([]);
  });

  it.each(registered)(
    "build a snapshot with no refused text for $service, from $planFile",
    async ({ service, planFile }) => {
      const text = await nodeFileSystem.readFile(
        `${root}/infra/plans/${planFile}`,
      );

      expect(refusedIn({ service, planFile, text }), HOW_TO_FIX).toEqual([]);
    },
  );

  it("give the field of a word that starts with /", () => {
    const text = "## Purpose\n\nRead /invented.\n";

    expect(refusedIn({ service: "demo", planFile: "demo.md", text })).toEqual([
      "infra/plans/demo.md: $.plans[0].purpose",
    ]);
  });
});
