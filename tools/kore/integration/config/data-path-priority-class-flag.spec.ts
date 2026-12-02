import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

test("data-path-priority-class is declared off in every overlay", async () => {
  for (const environment of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(environment);
    expect(
      repository.environment.features?.["data-path-priority-class"],
      environment,
    ).toBe(false);
  }
});
