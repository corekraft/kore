import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

test("postgresql-service-class-instances is declared off in every overlay", async () => {
  for (const environment of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(environment);
    expect(
      repository.environment.features?.["postgresql-service-class-instances"],
      environment,
    ).toBe(false);
  }
});
