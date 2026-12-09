import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { platformPlan } from "../../src/config/platform-domain.js";

test("the vps render holds corekraft.ca as its platform domain", async () => {
  const { environment } = await loadRepository("vps");
  expect(platformPlan(environment, {})).toEqual({
    domain: "corekraft.ca",
    organizationId: "platform",
  });
});

test("the local and managed-example renders keep their platform domains", async () => {
  const local = await loadRepository("local");
  const example = await loadRepository("managed-example");
  expect(platformPlan(local.environment, {}).domain).toBe("kore.internal");
  expect(platformPlan(example.environment, {}).domain).toBe(
    "platform.example.com",
  );
});
