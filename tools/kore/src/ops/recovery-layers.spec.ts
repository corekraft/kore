import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { componentValues, exists } from "../config/index.js";
import { statefulComponents } from "./recovery.js";
import { fakeRepository, serveDirectories, serveFiles } from "./ops-support.js";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../config/index.js");

const DISK_LAYER = "infra/values/db-disk.yaml";

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(exists).mockResolvedValue(true);
  serveDirectories({});
  serveFiles({ [`/repo/${DISK_LAYER}`]: "kind: PersistentVolumeClaim\n" });
});

const dbRepository = (environment: Record<string, unknown> = {}) =>
  fakeRepository({
    catalog: { components: [{ name: "db", kind: "helm", chart: "db" }] },
    environment,
  });

test("a values layer that componentValues leaves out does not make its component stateful, even when the environment lists it", async () => {
  vi.mocked(componentValues).mockReturnValue([]);
  const repository = dbRepository({
    componentValues: { db: [DISK_LAYER] },
  });
  expect(await statefulComponents("/repo", repository)).toEqual([]);
  expect(readFile).not.toHaveBeenCalledWith(`/repo/${DISK_LAYER}`, "utf8");
});

test("a values layer that componentValues returns for its component makes it stateful", async () => {
  vi.mocked(componentValues).mockReturnValue([DISK_LAYER]);
  const repository = dbRepository({
    componentValues: { db: [DISK_LAYER] },
  });
  expect(await statefulComponents("/repo", repository)).toEqual(["db"]);
  expect(componentValues).toHaveBeenCalledWith(
    repository,
    repository.catalog.components[0],
  );
});
