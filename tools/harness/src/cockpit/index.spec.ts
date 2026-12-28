import { describe, expect, it } from "vitest";
import * as cockpit from "./index.js";

describe("cockpit barrel", () => {
  it("lets other domains reach the cell words, the fake, the secret check, the plan reader, the since-date reader, the publish commands, the mandates run, the uptime commands, the lane record post, the factory record post, the watch loop and the time limit of its commands, and nothing else", () => {
    expect(Object.keys(cockpit).sort()).toEqual([
      "CELL_WORDS",
      "createFakeActivationSource",
      "dryRunOf",
      "dryRunUptimeOf",
      "factoryPublishOf",
      "findSecrets",
      "gitLogAt",
      "knownDomainsOf",
      "lanePublishOf",
      "limitedRunner",
      "mandatesRunOf",
      "postUptimeOf",
      "publishInputOf",
      "publishOf",
      "readPlan",
      "readProductFilesOf",
      "sinceDate",
      "tilesCheckOf",
      "watchOf",
    ]);
  });

  it("serves fixture cells through the fake it exports", () => {
    const source = cockpit.createFakeActivationSource({
      undercurrent: [
        {
          feature: "undercurrent-cockpit-plan",
          env: "kore-prod",
          cell: "active",
          since: "2026-12-10",
          reason: null,
        },
      ],
    });

    expect(source.cells("undercurrent")).toEqual([
      {
        feature: "undercurrent-cockpit-plan",
        env: "kore-prod",
        cell: "active",
        since: "2026-12-10",
        reason: null,
      },
    ]);
  });
});
