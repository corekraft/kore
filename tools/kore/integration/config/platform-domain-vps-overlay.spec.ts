import { expect, test } from "vitest";
import {
  loadRepository,
  platformPlan,
  validateRepository,
} from "../../src/config/index.js";

test("the vps render holds corekraft.ca as its platform domain", async () => {
  const { environment } = await loadRepository("vps");
  expect(platformPlan(environment, {})).toEqual({
    domain: "corekraft.ca",
    organizationId: "platform",
  });
});

test("the vps overlay declares the external Gateway with its internal domain, and validation refuses either one removed", async () => {
  const repository = await loadRepository("vps");
  const { environment } = repository;
  expect(environment.platform.internalDomain).toBe("internal.corekraft.ca");
  expect(environment.gateways?.external?.name).toBe("kore-gateway-external");
  const platform = { ...environment.platform };
  delete platform.internalDomain;
  const withoutInternalDomain = {
    ...repository,
    environment: { ...environment, platform },
  };
  await expect(validateRepository(withoutInternalDomain)).rejects.toThrow(
    "platform.internalDomain is required when gateways.external is declared",
  );
  const gateways = { ...environment.gateways };
  delete gateways.external;
  const withoutExternal = {
    ...repository,
    environment: { ...environment, gateways },
  };
  await expect(validateRepository(withoutExternal)).rejects.toThrow(
    "platform.internalDomain must equal platform.domain",
  );
});

test("the local and managed-example renders keep their platform domains", async () => {
  const local = await loadRepository("local");
  const example = await loadRepository("managed-example");
  expect(platformPlan(local.environment, {}).domain).toBe("kore.internal");
  expect(platformPlan(example.environment, {}).domain).toBe(
    "platform.example.com",
  );
});
