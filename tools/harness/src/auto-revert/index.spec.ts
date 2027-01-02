import { describe, expect, it, vi } from "vitest";
import { LiveChange } from "./index.js";

describe("the auto-revert barrel", () => {
  it("exposes the live check, which calls a change of the production layer live", async () => {
    const check = new LiveChange(vi.fn(async () => undefined));

    const verdict = await check.isLive(
      ["infra/environments/prod/environment.yaml"],
      [],
    );

    expect(verdict.live).toBe(true);
  });
});
