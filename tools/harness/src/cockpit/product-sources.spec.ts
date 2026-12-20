import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { knownDomainsOf, readProductFilesOf } from "./product-sources.js";

const ROOT = "/repo";

interface Tree {
  listings?: Record<string, string[]>;
  files?: Record<string, string>;
  directories?: string[];
}

function isFileSystem(value: unknown): value is FileSystem {
  return (
    typeof value === "object" &&
    value !== null &&
    "readdir" in value &&
    "readFile" in value &&
    "exists" in value &&
    "isDirectory" in value
  );
}

function treeFileSystem(tree: Tree): FileSystem {
  const fake = {
    async readdir(path: string): Promise<string[]> {
      const names = tree.listings?.[path];
      if (names === undefined) {
        throw Object.assign(new Error(`ENOENT: scandir '${path}'`), {
          code: "ENOENT",
        });
      }
      return names;
    },
    async readFile(path: string): Promise<string> {
      const text = tree.files?.[path];
      if (text === undefined) {
        throw Object.assign(new Error(`ENOENT: open '${path}'`), {
          code: "ENOENT",
        });
      }
      return text;
    },
    async exists(path: string): Promise<boolean> {
      return tree.files?.[path] !== undefined;
    },
    async isDirectory(path: string): Promise<boolean> {
      return (tree.directories ?? []).includes(path);
    },
  };
  if (!isFileSystem(fake)) {
    throw new Error("the fake file system lacks a method the reader uses");
  }
  return fake;
}

describe("readProductFilesOf returns the product folders in name order, with their PRODUCT.md texts", () => {
  it("returns one entry for each product folder, sorted by folder name", async () => {
    const fs = treeFileSystem({
      listings: { [`${ROOT}/docs/products`]: ["undercurrent", "flagger"] },
      directories: [
        `${ROOT}/docs/products/undercurrent`,
        `${ROOT}/docs/products/flagger`,
      ],
      files: {
        [`${ROOT}/docs/products/undercurrent/PRODUCT.md`]: "U",
        [`${ROOT}/docs/products/flagger/PRODUCT.md`]: "F",
      },
    });

    expect(await readProductFilesOf(fs, ROOT)).toEqual([
      { folder: "flagger", text: "F" },
      { folder: "undercurrent", text: "U" },
    ]);
  });
});

describe("readProductFilesOf gives no entry for a file or for a folder with no PRODUCT.md", () => {
  it("skips a README.md file and an empty folder in the products listing", async () => {
    const fs = treeFileSystem({
      listings: {
        [`${ROOT}/docs/products`]: ["README.md", "empty", "flagger"],
      },
      directories: [
        `${ROOT}/docs/products/empty`,
        `${ROOT}/docs/products/flagger`,
      ],
      files: {
        [`${ROOT}/docs/products/README.md`]: "# Products",
        [`${ROOT}/docs/products/flagger/PRODUCT.md`]: "F",
      },
    });

    expect(await readProductFilesOf(fs, ROOT)).toEqual([
      { folder: "flagger", text: "F" },
    ]);
  });
});

describe("readProductFilesOf returns an empty list when the products folder does not exist", () => {
  it("returns [] when the repository has no docs/products folder", async () => {
    const fs = treeFileSystem({});

    expect(await readProductFilesOf(fs, ROOT)).toEqual([]);
  });
});

describe("knownDomainsOf keeps only the domain folders that have a CHARTER.md, sorted by name", () => {
  it("returns the names that have a CHARTER.md, and drops a file and a folder without one", async () => {
    const fs = treeFileSystem({
      listings: {
        [`${ROOT}/docs/domains`]: [
          "undercurrent",
          "app-flags",
          "context-map.md",
        ],
      },
      directories: [
        `${ROOT}/docs/domains/undercurrent`,
        `${ROOT}/docs/domains/app-flags`,
      ],
      files: {
        [`${ROOT}/docs/domains/undercurrent/CHARTER.md`]: "C",
        [`${ROOT}/docs/domains/app-flags/CHARTER.md`]: "C",
      },
    });

    expect(await knownDomainsOf(fs, ROOT)).toEqual([
      "app-flags",
      "undercurrent",
    ]);
  });

  it("returns [] when the repository has no docs/domains folder", async () => {
    const fs = treeFileSystem({});

    expect(await knownDomainsOf(fs, ROOT)).toEqual([]);
  });
});
