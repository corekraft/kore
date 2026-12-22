import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { publish, RECORD } from "./lane-publish-support.js";

describe("cockpit lane-publish --dry-run", () => {
  it("prints the record of the lane undercurrent from its Cockpit section, its pulls and its writers, and dispatches nothing", async () => {
    const lane = publish();

    const outcome = await lane.run();

    expect(outcome).toEqual({
      ok: true,
      stdout: `${JSON.stringify(RECORD, null, 2)}\n`,
    });
    expect(lane.dispatches()).toEqual([]);
  });

  it("prints a record the lane record schema accepts", async () => {
    const schemaDir = resolve(
      import.meta.dirname,
      "../../../../apps/undercurrent/schema",
    );
    const { checkSnapshot } = await import(
      pathToFileURL(`${schemaDir}/check.mjs`).href
    );
    const schema = JSON.parse(
      readFileSync(`${schemaDir}/lane-record.schema.json`, "utf8"),
    );

    const outcome = await publish().run();

    expect(checkSnapshot(schema, outcome.ok ? outcome.stdout : "")).toEqual([]);
  });

  it("cuts free text to 80 characters", async () => {
    const lane = publish({
      handoff: `## Cockpit\nGoal: ${"a ".repeat(50)}\nNow: short`,
    });

    const outcome = await lane.run();

    expect(JSON.parse(outcome.ok ? outcome.stdout : "{}").goal).toBe(
      "a ".repeat(40),
    );
  });
});
