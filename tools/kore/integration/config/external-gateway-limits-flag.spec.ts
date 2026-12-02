import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

test("external-gateway-limits is declared off in every overlay", async () => {
  for (const environment of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(environment);
    expect(
      repository.environment.features?.["external-gateway-limits"],
      environment,
    ).toBe(false);
  }
});
