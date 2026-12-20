import { ProductsError } from "./error.js";

export interface ProductFile {
  folder: string;
  text: string;
}

export interface ProductRecord {
  slug: string;
  name: string;
  domains: string[];
  lane: string;
}

const SLUG = /^[a-z][a-z0-9-]*$/;
const FENCE = "---";
const HEADING = /^# (.+)$/;

interface Parts {
  block: string[];
  body: string[];
}

function pathOf(slug: string): string {
  return `docs/products/${slug}/PRODUCT.md`;
}

function splitFront(text: string, slug: string): Parts {
  const lines = text.split("\n").map((line) => line.replace(/\r$/, ""));
  const close = lines.indexOf(FENCE, 1);
  if (lines[0] !== FENCE || close === -1) {
    throw new ProductsError(
      `${pathOf(slug)} has no front matter. Add a block between two --- lines with the keys domains and lane.`,
    );
  }
  return { block: lines.slice(1, close), body: lines.slice(close + 1) };
}

function hasKey(block: string[], key: string): boolean {
  return block.some((line) => line.startsWith(`${key}:`));
}

function requireKey(block: string[], key: string, slug: string): void {
  if (!hasKey(block, key)) {
    throw new ProductsError(
      `${pathOf(slug)} has no ${key} key. Add ${key}: to the front matter.`,
    );
  }
}

function domainsOf(block: string[]): string[] {
  const at = block.findIndex((line) => line.startsWith("domains:"));
  const inline = block[at]?.slice("domains:".length).trim() ?? "";
  if (inline.startsWith("[") && inline.endsWith("]")) {
    return inline
      .slice(1, -1)
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
  }
  const items: string[] = [];
  for (const line of block.slice(at + 1)) {
    const item = /^\s*-\s*(.*)$/.exec(line);
    if (item === null) {
      break;
    }
    items.push(item[1]?.trim() ?? "");
  }
  return items;
}

function laneOf(block: string[]): string {
  const line = block.find((entry) => entry.startsWith("lane:"));
  return line?.slice("lane:".length).trim() ?? "";
}

function nameOf(body: string[], slug: string): string {
  for (const line of body) {
    const heading = HEADING.exec(line);
    if (heading?.[1] !== undefined) {
      return heading[1].trim();
    }
  }
  throw new ProductsError(
    `${pathOf(slug)} has no first heading. Add a line that starts with # after the front matter.`,
  );
}

function readProductFile(file: ProductFile): ProductRecord {
  if (!SLUG.test(file.folder)) {
    throw new ProductsError(
      `${file.folder} is not a valid product slug. Rename the folder to match ^[a-z][a-z0-9-]*$.`,
    );
  }
  const { block, body } = splitFront(file.text, file.folder);
  requireKey(block, "domains", file.folder);
  requireKey(block, "lane", file.folder);
  return {
    slug: file.folder,
    name: nameOf(body, file.folder),
    domains: domainsOf(block),
    lane: laneOf(block),
  };
}

export function readProductFiles(files: ProductFile[]): ProductRecord[] {
  return files.map(readProductFile);
}
