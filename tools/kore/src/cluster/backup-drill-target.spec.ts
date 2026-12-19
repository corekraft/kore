import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { fakeRunner } from "./cluster-support.js";
import { clusterDrillTarget } from "./backup-drill-target.js";
import {
  dropDatabase,
  loadDump,
  psqlOutput,
  serverMajor,
} from "./restore-target-server.js";

vi.mock("./restore-target-server.js", () => ({
  dropDatabase: vi.fn(),
  loadDump: vi.fn(),
  psqlOutput: vi.fn(),
  serverMajor: vi.fn(),
}));

const REPOSITORY = {} as Repository;
const CELL = {
  namespace: "backup-canary",
  primary: "canary-db-1",
  cluster: "canary-db",
};
const PLAINTEXT = "CREATE TABLE canary_rows (id int, label text);";

beforeEach(() => {
  vi.resetAllMocks();
});

test("names the cluster as the target", () => {
  const { runner } = fakeRunner();

  expect(clusterDrillTarget(REPOSITORY, runner, CELL).name).toBe("canary-db");
});

test("runs each query on the cluster's primary", async () => {
  vi.mocked(psqlOutput).mockResolvedValue("1|alpha");
  const { runner } = fakeRunner();

  const target = clusterDrillTarget(REPOSITORY, runner, CELL);
  await target.psql("canary_drill", "SELECT id, label FROM canary_rows");

  expect(psqlOutput).toHaveBeenCalledWith(
    REPOSITORY,
    runner,
    CELL,
    "canary_drill",
    "SELECT id, label FROM canary_rows",
  );
});

test("serves the major, the load and the drop of the cluster server through restore-target-server", async () => {
  vi.mocked(serverMajor).mockResolvedValue(16);
  const { runner } = fakeRunner();
  const target = clusterDrillTarget(REPOSITORY, runner, CELL);

  await expect(target.serverMajor()).resolves.toBe(16);
  await target.loadDump("canary_drill", PLAINTEXT);
  await target.dropDatabase("canary_drill");

  expect(serverMajor).toHaveBeenCalledWith(REPOSITORY, runner, CELL);
  expect(loadDump).toHaveBeenCalledWith(
    REPOSITORY,
    runner,
    CELL,
    "canary_drill",
    { create: true, replace: false, plaintext: PLAINTEXT },
  );
  expect(dropDatabase).toHaveBeenCalledWith(
    REPOSITORY,
    runner,
    CELL,
    "canary_drill",
  );
});
