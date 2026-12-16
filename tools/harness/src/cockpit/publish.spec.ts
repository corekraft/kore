import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { dryRunOf } from "./publish.js";

describe("dryRunOf refuses a catalog line whose plan file is missing", () => {
  it("names the missing plan file and the catalog line to fix", async () => {
    const fs = {
      readdir: async () => ["demo.yaml"],
      readFile: async (path: string) => {
        if (path.endsWith("service-plans.txt")) {
          return "demo demo.md\n";
        }
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      },
    } as unknown as FileSystem;

    expect(await dryRunOf(fs, "/repo", "2026-12-16T09:00:00Z")).toEqual({
      ok: false,
      stderr: [
        "infra/plans/demo.md is named for the service demo in tools/kore/src/config/service-plans.txt, but no such file exists. Add the plan file, or remove its line from the catalog.\n",
      ],
    });
  });
});

describe("dryRunOf lets a programming error through instead of reporting it as a plan problem", () => {
  it("rejects with the TypeError when a plan read returns something that is not text", async () => {
    const fs = {
      readdir: async () => ["demo.yaml"],
      readFile: async (path: string) =>
        path.endsWith("service-plans.txt")
          ? "demo demo.md\n"
          : (42 as unknown as string),
    } as unknown as FileSystem;

    await expect(dryRunOf(fs, "/repo", "2026-12-16T09:00:00Z")).rejects.toThrow(
      TypeError,
    );
  });
});

const PLAN_TEXT =
  "## Purpose\n\nShow the demo cockpit.\n\n### Step 0: Add the probe\n\n- [ ] [Open](https://github.com/corekraft/kore/issues/5002)\n";

function fsWithDemoPlan(): FileSystem {
  return {
    readdir: async () => ["demo.yaml"],
    readFile: async (path: string) => {
      if (path.endsWith("service-plans.txt")) {
        return "demo demo.md\n";
      }
      return PLAN_TEXT;
    },
  } as unknown as FileSystem;
}

describe("dryRunOf claims no reading it did not measure", () => {
  it("leaves ideas, features and uptime empty for each service, and changes empty", async () => {
    const outcome = await dryRunOf(
      fsWithDemoPlan(),
      "/repo",
      "2026-12-16T09:00:00Z",
    );

    const snapshot = JSON.parse(outcome.ok ? outcome.stdout : "{}");
    expect({ services: snapshot.services, changes: snapshot.changes }).toEqual({
      services: [{ name: "demo", ideas: [], features: [], uptime: {} }],
      changes: [],
    });
  });

  it("stamps the dry run's time as observedAt and generatedAt, with schemaVersion 1", async () => {
    const outcome = await dryRunOf(
      fsWithDemoPlan(),
      "/repo",
      "2026-12-16T09:00:00Z",
    );

    const snapshot = JSON.parse(outcome.ok ? outcome.stdout : "{}");
    expect({
      schemaVersion: snapshot.schemaVersion,
      observedAt: snapshot.observedAt,
      generatedAt: snapshot.generatedAt,
    }).toEqual({
      schemaVersion: 1,
      observedAt: "2026-12-16T09:00:00Z",
      generatedAt: "2026-12-16T09:00:00Z",
    });
  });
});
