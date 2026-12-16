import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { dryRunOf, dryRunSnapshot } from "./publish.js";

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

const DEMO = {
  service: "demo",
  planFile: "demo.md",
  text: "## Purpose\n\nShow the demo cockpit.\n\n### Step 0: Add the probe\n\n- [ ] [Open](https://github.com/corekraft/kore/issues/5002)\n",
};

const OTHER = {
  service: "other",
  planFile: "other.md",
  text: "## Purpose\n\nShow the other cockpit.\n\n### Step 0: Keep the plan\n\n- [x] [Shipped](https://github.com/corekraft/kore/issues/5003)\n",
};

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

describe("dryRunSnapshot prints the plan block of each service that has a plan", () => {
  it("lists each planned service, in the order it was given", () => {
    const snapshot = dryRunSnapshot("2026-12-16T09:00:00Z", [DEMO, OTHER]);

    expect({
      services: snapshot.services.map((service) => service.name),
      plans: snapshot.plans.map((plan) => plan.service),
    }).toEqual({ services: ["demo", "other"], plans: ["demo", "other"] });
  });
});

describe("dryRunSnapshot claims no reading it did not measure", () => {
  it("leaves ideas, features and uptime empty for each service, and changes empty", () => {
    const snapshot = dryRunSnapshot("2026-12-16T09:00:00Z", [DEMO]);

    expect({ services: snapshot.services, changes: snapshot.changes }).toEqual({
      services: [{ name: "demo", ideas: [], features: [], uptime: {} }],
      changes: [],
    });
  });

  it("stamps the dry run's time as observedAt and generatedAt, with schemaVersion 1", () => {
    expect(dryRunSnapshot("2026-12-16T09:00:00Z", [])).toEqual({
      schemaVersion: 1,
      observedAt: "2026-12-16T09:00:00Z",
      generatedAt: "2026-12-16T09:00:00Z",
      services: [],
      plans: [],
      changes: [],
    });
  });
});
