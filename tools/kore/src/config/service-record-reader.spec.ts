import { readdir } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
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
  }, "nonprod");
  expect(folders).toEqual(["infra/services"]);
  expect(files).toEqual([
    "infra/services/blog.yaml",
    "infra/services/shop.yaml",
  ]);
});

test("names the record path of a service in the record folder, for an environment or for none", () => {
  expect(serviceRecordPaths("nonprod", "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
  expect(serviceRecordPaths(undefined, "shop")).toEqual([
    "infra/services/shop.yaml",
  ]);
});

test("lists the records of a folder read from the root", async () => {
  vi.mocked(readdir).mockResolvedValue(["shop.yaml", "notes.txt"] as never);
  expect(await serviceRecordFilesIn("/repo", "nonprod")).toEqual([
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
