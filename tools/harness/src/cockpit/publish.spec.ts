import { describe, expect, it } from "vitest";
import { dryRunSnapshot } from "./publish.js";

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
