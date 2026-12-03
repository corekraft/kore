import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { documents, renderComponent } from "./data-path-qos-support.js";

const run = test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1");

const NETWORK_TIMEOUT_MS = 120_000;

const flag = "data-path-priority-class";
const className = "kore-platform-critical";

function withPriority(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: on },
    },
  };
}

function priorityClassNames(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(priorityClassNames);
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => {
      if (key !== "priorityClassName") {
        return priorityClassNames(child);
      }
      return typeof child === "string" && child !== "" ? [child] : [];
    });
  }
  return [];
}

run(
  "flag off: the policy controller names no kore priority class",
  async () => {
    const repository = withPriority(await loadRepository("local"), false);
    const names = priorityClassNames(
      documents(renderComponent(repository, "policy-controller")),
    );
    if (names.length > 0) {
      throw new Error(`names ${names.join(", ")} with the flag off`);
    }
  },
  NETWORK_TIMEOUT_MS,
);

run(
  "flag on: the webhook and the leases-cleanup Job name the kore-owned class",
  async () => {
    const repository = withPriority(await loadRepository("local"), true);
    const names = priorityClassNames(
      documents(renderComponent(repository, "policy-controller")),
    );
    if (names.length < 2) {
      throw new Error(
        `expected the webhook and the cleanup Job, found ${names.length}`,
      );
    }
    for (const name of names) {
      if (name !== className) {
        throw new Error(`names ${name}, not ${className}`);
      }
    }
  },
  NETWORK_TIMEOUT_MS,
);
