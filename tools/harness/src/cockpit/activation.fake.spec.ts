import { describe, expect, it } from "vitest";
import { createFakeActivationSource } from "./activation.fake.js";
import type { ActivationCell } from "./activation.js";

const SERVICE = "undercurrent";

const FIXTURE_CELLS: ActivationCell[] = [
  {
    feature: "undercurrent-cockpit-plan",
    env: "kore-nonprod",
    cell: "blank",
    since: null,
    reason: null,
  },
  {
    feature: "undercurrent-cockpit-plan",
    env: "kore-prod",
    cell: "off",
    since: null,
    reason: null,
  },
  {
    feature: "undercurrent-cockpit-ideas",
    env: "kore-nonprod",
    cell: "ready",
    since: null,
    reason: null,
  },
  {
    feature: "undercurrent-cockpit-ideas",
    env: "kore-prod",
    cell: "active",
    since: "2026-12-10",
    reason: null,
  },
  {
    feature: "undercurrent-cockpit-uptime",
    env: "kore-prod",
    cell: "not-proven",
    since: "2026-12-12",
    reason: "test failed",
  },
];

describe("activation source fake", () => {
  it("serves each feature's cells with its environment, since-date and reason", () => {
    const source = createFakeActivationSource({ [SERVICE]: FIXTURE_CELLS });

    expect(source.cells(SERVICE)).toEqual(FIXTURE_CELLS);
  });

  it("serves no cells for a service that has no fixture", () => {
    const source = createFakeActivationSource({ [SERVICE]: FIXTURE_CELLS });

    expect(source.cells("no-such-service")).toEqual([]);
  });

  it("serves no cells for a service named like an object property", () => {
    const source = createFakeActivationSource({ [SERVICE]: FIXTURE_CELLS });

    expect(source.cells("constructor")).toEqual([]);
  });

  it("serves a copy, so a caller that edits the result leaves the next read unchanged", () => {
    const source = createFakeActivationSource({ [SERVICE]: FIXTURE_CELLS });

    source.cells(SERVICE).push({
      feature: "undercurrent-cockpit-extra",
      env: "kore-nonprod",
      cell: "off",
      since: null,
      reason: null,
    });

    expect(source.cells(SERVICE)).toEqual(FIXTURE_CELLS);
  });
});
