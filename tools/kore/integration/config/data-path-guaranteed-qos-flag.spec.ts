import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

// ADR: 0152
// The Guaranteed QoS flag for the data path (issue 1593) is registered in every overlay and off in every one:
// it turns on only through `harness flag activate`, after a recorded live outcome (AGENTS.md, It just works).

test("data-path-guaranteed-qos is declared off in every overlay", async () => {
  for (const environment of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(environment);
    expect(
      repository.environment.features?.["data-path-guaranteed-qos"],
      environment,
    ).toBe(false);
  }
});
