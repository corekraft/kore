import { beforeEach, expect, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readdir: vi.fn(), readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);
const path = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock("node:path", () => path);
vi.mock("./yaml-record.js", () => ({ parseRecord: vi.fn() }));

import { loadBackupExceptions } from "./backup-exceptions-load.js";
import { parseRecord } from "./yaml-record.js";

const root = "/repo";
const base = `${root}/infra/environments/vps/backup-exceptions`;
const file =
  "infra/environments/vps/backup-exceptions/database/leads--vps/leads-db.yaml";
const absolute = `${root}/${file}`;
const yamlText = "apiVersion: platform.kore.dev/v1alpha1\n";

function manifest() {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "BackupException",
    metadata: { name: "leads-db" },
    spec: {
      environment: "vps",
      claim: {
        kind: "database",
        namespace: "leads--vps",
        name: "leads-db",
      },
      reason: "the leads report copy can be rebuilt from source",
      owner: "data-lead",
      reviewDate: "2026-07-31",
      acceptedDataLoss: "7 days of lead exports",
    },
  };
}

function useFiles(
  directories: Record<string, string[]>,
  files: Record<string, string>,
): void {
  fs.readdir.mockImplementation(async (directory: string) => {
    const entries = directories[directory];
    if (entries === undefined) {
      throw Object.assign(new Error("not found"), { code: "ENOENT" });
    }
    return entries;
  });
  fs.readFile.mockImplementation(async (target: string) => files[target] ?? "");
  vi.mocked(parseRecord).mockResolvedValue(manifest());
}

function oneRecordLayout(): {
  directories: Record<string, string[]>;
  files: Record<string, string>;
} {
  return {
    directories: {
      [base]: ["database"],
      [`${base}/database`]: ["leads--vps"],
      [`${base}/database/leads--vps`]: ["leads-db.yaml"],
    },
    files: { [absolute]: yamlText },
  };
}

beforeEach(() => {
  path.join.mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(parseRecord).mockReset();
});

test("a valid record loads from the environment path with its claim and review fields", async () => {
  const layout = oneRecordLayout();
  useFiles(layout.directories, layout.files);
  await expect(loadBackupExceptions(root, "vps")).resolves.toEqual([
    {
      file,
      environment: "vps",
      name: "leads-db",
      claim: {
        kind: "database",
        namespace: "leads--vps",
        name: "leads-db",
      },
      reason: "the leads report copy can be rebuilt from source",
      owner: "data-lead",
      reviewDate: "2026-07-31",
      acceptedDataLoss: "7 days of lead exports",
    },
  ]);
  expect(fs.readFile).toHaveBeenCalledWith(absolute, "utf8");
  expect(parseRecord).toHaveBeenCalledWith(file, yamlText);
});

test("an environment with no backup-exceptions folder loads no record", async () => {
  useFiles({}, {});
  await expect(loadBackupExceptions(root, "vps")).resolves.toEqual([]);
  expect(parseRecord).not.toHaveBeenCalled();
});

test("the load refuses a record with an unknown field, naming the file, the field and the fix", async () => {
  const layout = oneRecordLayout();
  useFiles(layout.directories, layout.files);
  const invalid = manifest();
  vi.mocked(parseRecord).mockResolvedValue({
    ...invalid,
    spec: { ...invalid.spec, expires: "2027-01-01" },
  });
  await expect(loadBackupExceptions(root, "vps")).rejects.toThrow(
    `${file}: spec.expires is not a field of a BackupException; remove it; allowed fields are apiVersion, kind, metadata.name, spec.environment, spec.claim, spec.reason, spec.owner, spec.reviewDate and spec.acceptedDataLoss`,
  );
});

test("the load refuses a record whose name differs from its file stem, naming the field and the fix", async () => {
  const layout = oneRecordLayout();
  useFiles(layout.directories, layout.files);
  const invalid = manifest();
  vi.mocked(parseRecord).mockResolvedValue({
    ...invalid,
    metadata: { name: "other-db" },
  });
  await expect(loadBackupExceptions(root, "vps")).rejects.toThrow(
    `${file}: metadata.name other-db must equal the file name leads-db; rename the record or the file so they match`,
  );
});

test("the load refuses an exception for a claim absent from the delivered claims it is given", async () => {
  const layout = oneRecordLayout();
  useFiles(layout.directories, layout.files);
  await expect(
    loadBackupExceptions(root, "vps", {
      deliveredClaims: [
        {
          kind: "database",
          namespace: "other--vps",
          name: "other-db",
        },
      ],
    }),
  ).rejects.toThrow(
    `${file}: spec.claim database/leads--vps/leads-db is not a claim of vps's delivered records`,
  );
});
