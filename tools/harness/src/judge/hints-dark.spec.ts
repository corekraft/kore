import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

// One overlay per environment, each turning one flag on or off, as a diff adds it.
const overlay = (env: string, flag: string, value: boolean): ChangedFile =>
  file(`infra/environments/${env}/environment.yaml`, [
    [ctx('  "features": {'), add(`    "${flag}": ${value},`), ctx("  }")],
  ]);

describe("hintsFor dark-launched: which flags a diff turns on", () => {
  it("matches a diff turning several flags on, each only in local", () => {
    expect(
      hintsFor("dark-launched", [
        overlay("local", "decision-supersedes", true),
        overlay("local", "decision-research-first", true),
        overlay("local", "decision-ask-outside-product", true),
      ]),
    ).toMatchObject({ flagOnlyInLocal: true });
  });

  it("does not match when one flag is turned on outside local, even beside local flags", () => {
    expect(
      hintsFor("dark-launched", [
        overlay("local", "decision-supersedes", true),
        overlay("staging", "decision-research-first", true),
      ]),
    ).toMatchObject({ flagOnlyInLocal: false });
  });
});
