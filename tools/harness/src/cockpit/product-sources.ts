import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";

function isMissing(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

async function namesIn(fs: FileSystem, directory: string): Promise<string[]> {
  try {
    return await fs.readdir(directory);
  } catch (error) {
    if (isMissing(error)) {
      return [];
    }
    throw error;
  }
}

export async function readProductFilesOf(
  fs: FileSystem,
  root: string,
): Promise<{ folder: string; text: string }[]> {
  const productsDirectory = join(root, "docs", "products");
  const names = [...(await namesIn(fs, productsDirectory))].sort();
  const products: { folder: string; text: string }[] = [];
  for (const folder of names) {
    const folderPath = join(productsDirectory, folder);
    if (!(await fs.isDirectory(folderPath))) {
      continue;
    }
    const productPath = join(folderPath, "PRODUCT.md");
    if (!(await fs.exists(productPath))) {
      continue;
    }
    products.push({ folder, text: await fs.readFile(productPath) });
  }
  return products;
}

export async function knownDomainsOf(
  fs: FileSystem,
  root: string,
): Promise<string[]> {
  const domainsDirectory = join(root, "docs", "domains");
  const names = [...(await namesIn(fs, domainsDirectory))].sort();
  const domains: string[] = [];
  for (const name of names) {
    const domainPath = join(domainsDirectory, name);
    if (!(await fs.isDirectory(domainPath))) {
      continue;
    }
    if (await fs.exists(join(domainPath, "CHARTER.md"))) {
      domains.push(name);
    }
  }
  return domains;
}
