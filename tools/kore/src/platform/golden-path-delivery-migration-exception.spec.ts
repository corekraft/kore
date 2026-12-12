import { expect, test } from "vitest";
import {
  refuseMigrationWithoutRoute,
  type MigrationRoute,
} from "./golden-path-delivery-migration-exception.js";

const ready: MigrationRoute = {
  environment: "nonprod",
  service: "undercurrent",
  databases: true,
  ghcrPull: true,
  releaseFile: true,
};

function refusal(route: MigrationRoute): string {
  try {
    refuseMigrationWithoutRoute(route);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
}

test("accepts a service whose three conditions hold", () => {
  expect(() => refuseMigrationWithoutRoute(ready)).not.toThrow();
});

test("names the environment and the service in the refusal", () => {
  const message = refusal({ ...ready, databases: false });

  expect(message).toContain("nonprod");
  expect(message).toContain("undercurrent");
});

test("names golden-path-databases and that it must be activated when it is off", () => {
  const message = refusal({ ...ready, databases: false });

  expect(message).toContain("golden-path-databases is off");
  expect(message).toContain(
    "wait until golden-path-databases is activated in nonprod",
  );
  expect(message).not.toContain("app-image-ghcr-pull");
  expect(message).not.toContain("release.json");
});

test("names app-image-ghcr-pull and that it must be activated when it is off", () => {
  const message = refusal({ ...ready, ghcrPull: false });

  expect(message).toContain("app-image-ghcr-pull is off");
  expect(message).toContain(
    "wait until app-image-ghcr-pull is activated in nonprod",
  );
  expect(message).not.toContain("golden-path-databases");
});

test("names the missing release file path and how to publish it", () => {
  const message = refusal({ ...ready, releaseFile: false });

  expect(message).toContain(
    "infra/environments/nonprod/services/undercurrent.release.json",
  );
  expect(message).toContain("publish the release");
});

test("names every false condition together", () => {
  const message = refusal({
    ...ready,
    databases: false,
    ghcrPull: false,
    releaseFile: false,
  });

  expect(message).toContain("golden-path-databases is off");
  expect(message).toContain("app-image-ghcr-pull is off");
  expect(message).toContain("undercurrent.release.json");
});
