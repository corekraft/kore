import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { servicePlanOf } from "./service-plans.js";

vi.mock("node:fs/promises");

const catalog = "/repo/tools/kore/src/config/service-plans.txt";

let files: Record<string, string> = {};

beforeEach(() => {
  files = {};
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (typeof path !== "string" || !(path in files)) {
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }
    return files[path] ?? "";
  });
});

test("the plan lookup returns the plan file name that the catalog names for a service", async () => {
  files = {
    [catalog]: "undercurrent 24-undercurrent-cockpit.md\n",
  };
  expect(await servicePlanOf("/repo", "undercurrent")).toBe(
    "24-undercurrent-cockpit.md",
  );
});

test("the plan lookup returns null for a service with no catalog line", async () => {
  files = {
    [catalog]: "undercurrent 24-undercurrent-cockpit.md\n",
  };
  expect(await servicePlanOf("/repo", "shop")).toBeNull();
});

test("a catalog plan that points outside infra/plans fails the plan lookup for a slash, a backslash or a dot-dot, naming the line", async () => {
  for (const plan of ["nested/plan.md", "nested\\plan.md", "../secret.md"]) {
    files = {
      [catalog]: `shop ${plan}\n`,
    };
    await expect(servicePlanOf("/repo", "shop")).rejects.toThrow(
      `tools/kore/src/config/service-plans.txt: line 1: the plan of shop must name a file directly in infra/plans/, with no slash and no "..": ${JSON.stringify(plan)} is not such a file name`,
    );
  }
});

test("a repository with no plan catalog answers null from the plan lookup for every service", async () => {
  expect(await servicePlanOf("/repo", "shop")).toBeNull();
});
