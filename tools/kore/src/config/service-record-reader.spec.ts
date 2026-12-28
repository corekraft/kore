import { readdir } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  environmentRecordsFolder,
  readServiceRecord,
  recordFolderFiles,
  serviceRecordFiles,
  serviceRecordFilesIn,
  serviceRecordPaths,
} from "./service-record-reader.js";

vi.mock("node:fs/promises");

beforeEach(() => {
  vi.mocked(readdir).mockReset();
});

test("lists the yaml records of the record folder in file name order", async () => {
  const folders: string[] = [];
  const files = await serviceRecordFiles(async (folder) => {
    folders.push(folder);
    return [
      "infra/services/shop.yaml",
      "infra/services/notes.txt",
      "infra/services/blog.json",
      "infra/services/blog.yaml",
    ];
  }, "prod");
  expect(folders).toEqual(["infra/services"]);
  expect(files).toEqual([
    "infra/services/blog.yaml",
    "infra/services/shop.yaml",
  ]);
});

test("names the record path of a service in the record folder, for an environment or for none", () => {
  expect(serviceRecordPaths("prod", "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
  expect(serviceRecordPaths(undefined, "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
});

test("lists the records of a folder read from the root", async () => {
  vi.mocked(readdir).mockResolvedValue(["shop.yaml", "notes.txt"] as never);
  expect(await serviceRecordFilesIn("/repo", "prod")).toEqual([
    "infra/services/shop.yaml",
  ]);
  expect(readdir).toHaveBeenCalledWith("/repo/infra/services");
});

test("a record folder that is missing holds no records", async () => {
  vi.mocked(readdir).mockRejectedValue(
    Object.assign(new Error("gone"), { code: "ENOENT" }),
  );
  expect(await serviceRecordFilesIn("/repo", "nonprod")).toEqual([]);
});

test("a folder read without the missing-folder allowance raises the missing-folder error", async () => {
  const missing = Object.assign(new Error("gone"), { code: "ENOENT" });
  vi.mocked(readdir).mockRejectedValue(missing);
  await expect(recordFolderFiles("/repo", "infra/services")).rejects.toBe(
    missing,
  );
});

test("a record folder that cannot be read raises its error to the caller", async () => {
  const denied = Object.assign(new Error("denied"), {
    code: "EACCES",
    path: "/repo/infra/services",
  });
  vi.mocked(readdir).mockRejectedValue(denied);
  await expect(serviceRecordFilesIn("/repo", "nonprod")).rejects.toBe(denied);
});

test("reads the record of a service from the first path that holds it, and gives none when no path does", async () => {
  const read = vi.fn(async (file: string) =>
    file === "infra/services/shop.yaml" ? "kind: Service" : undefined,
  );
  expect(await readServiceRecord("nonprod", "shop", read)).toEqual({
    file: "infra/services/shop.yaml",
    text: "kind: Service",
  });
  expect(await readServiceRecord("nonprod", "blog", read)).toBeUndefined();
});

test("local and nonprod read their records folder after infra/services, and prod, vps and a lookup with no environment read only infra/services", () => {
  expect(serviceRecordPaths("local", "shop")).toEqual([
    "infra/services/shop.yaml",
    "infra/environments/local/records/shop.yaml",
  ]);
  expect(serviceRecordPaths("nonprod", "shop")).toEqual([
    "infra/services/shop.yaml",
    "infra/environments/nonprod/records/shop.yaml",
  ]);
  expect(serviceRecordPaths("prod", "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
  expect(serviceRecordPaths("vps", "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
  expect(serviceRecordPaths(undefined, "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
});

test("names the records folder of local and nonprod, and no folder for prod", () => {
  expect(environmentRecordsFolder("local")).toBe(
    "infra/environments/local/records",
  );
  expect(environmentRecordsFolder("nonprod")).toBe(
    "infra/environments/nonprod/records",
  );
  expect(environmentRecordsFolder("prod")).toBeUndefined();
});

test("lists the records of the environment's folder after those of infra/services, each in file name order", async () => {
  const folders: string[] = [];
  const files = await serviceRecordFiles(async (folder) => {
    folders.push(folder);
    return folder === "infra/services"
      ? ["infra/services/shop.yaml"]
      : [
          "infra/environments/local/records/blog.yaml",
          "infra/environments/local/records/app.yaml",
        ];
  }, "local");
  expect(folders).toEqual([
    "infra/services",
    "infra/environments/local/records",
  ]);
  expect(files).toEqual([
    "infra/services/shop.yaml",
    "infra/environments/local/records/app.yaml",
    "infra/environments/local/records/blog.yaml",
  ]);
});

test("reads a record that only the environment's records folder holds", async () => {
  const read = vi.fn(async (file: string) =>
    file === "infra/environments/local/records/shop.yaml"
      ? "kind: Service"
      : undefined,
  );
  expect(await readServiceRecord("local", "shop", read)).toEqual({
    file: "infra/environments/local/records/shop.yaml",
    text: "kind: Service",
  });
});

test("refuses a name that both infra/services and the records folder hold, and names both files", async () => {
  const read = async (file: string) => `${file}: kind: Service`;
  await expect(readServiceRecord("local", "shop", read)).rejects.toThrow(
    "infra/services/shop.yaml and infra/environments/local/records/shop.yaml both name the Service shop. Keep one record and delete the other, so that each Service has one record.",
  );
});
