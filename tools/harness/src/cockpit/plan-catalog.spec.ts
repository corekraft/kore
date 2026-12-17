import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { readPlanCatalog, serviceNamesOf } from "./plan-catalog.js";

function fakeFs(files: Record<string, string>, dirs: Record<string, string[]>) {
  return {
    readFile: vi.fn(async (path: string) => {
      if (path in files) {
        return files[path]!;
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    readdir: vi.fn(async (path: string) => dirs[path] ?? []),
  } as unknown as FileSystem;
}

describe("readPlanCatalog maps each service to the plan file it names", () => {
  it("maps the service name to its plan file", async () => {
    const fs = fakeFs(
      {
        "/repo/tools/kore/src/config/service-plans.txt":
          "undercurrent 24-undercurrent-cockpit.md\n",
      },
      {},
    );

    expect(await readPlanCatalog(fs, "/repo")).toEqual(
      new Map([["undercurrent", "24-undercurrent-cockpit.md"]]),
    );
  });

  it("reads an empty catalog when the catalog file is missing", async () => {
    expect(await readPlanCatalog(fakeFs({}, {}), "/repo")).toEqual(new Map());
  });

  it("refuses a plan that names a path and names the line to fix", async () => {
    const fs = fakeFs(
      {
        "/repo/tools/kore/src/config/service-plans.txt":
          "undercurrent a/b.md\n",
      },
      {},
    );

    await expect(readPlanCatalog(fs, "/repo")).rejects.toThrow(
      new Error(
        'tools/kore/src/config/service-plans.txt: line 1: the plan of undercurrent must name a file directly in infra/plans/, with no slash and no "..": "a/b.md" is not such a file name',
      ),
    );
  });
});

describe("serviceNamesOf lists the services that have a registration file", () => {
  it("lists the registration files by service name, sorted, and ignores other files", async () => {
    const fs = fakeFs(
      {},
      {
        "/repo/infra/services": [
          "undercurrent.yaml",
          "README.md",
          "delivery-probe.yaml",
        ],
      },
    );

    expect(await serviceNamesOf(fs, "/repo")).toEqual([
      "delivery-probe",
      "undercurrent",
    ]);
  });
});
