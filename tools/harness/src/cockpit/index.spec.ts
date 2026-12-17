import { describe, expect, it } from "vitest";
import * as cockpit from "./index.js";

describe("cockpit barrel", () => {
  it("lets other domains reach the cell words, the fake, the secret check, the plan reader, the since-date reader, the publish commands and the uptime commands, and nothing else", () => {
    expect(Object.keys(cockpit).sort()).toEqual([
      "CELL_WORDS",
      "createFakeActivationSource",
      "dryRunOf",
      "dryRunTilesUptimeOf",
      "dryRunUptimeOf",
      "findSecrets",
      "gitLogAt",
      "postTilesUptimeOf",
      "postUptimeOf",
      "publishOf",
      "readPlan",
      "sinceDate",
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
