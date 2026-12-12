import type { Component, ComponentReader } from "./component-reach.js";
import { CATALOG_PATH } from "./hostname-claims-tree.js";

export const NO_FEATURE_FLAG = "(no featureFlag)";

export type BaseFile = (path: string) => Promise<string | undefined>;

export interface HeadSources {
  list(): Promise<readonly string[] | undefined>;
  read(path: string): Promise<string | undefined>;
}

interface CatalogRecord {
  readonly name: string;
  readonly featureFlag?: string;
  readonly entry?: string;
}

const SPECIFIER = /\b(?:from|import)\s*\(?\s*["']([^"'\n]+)["']/g;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCatalogRecord = (value: unknown): value is CatalogRecord =>
  isRecord(value) &&
  typeof value.name === "string" &&
  (value.featureFlag === undefined || typeof value.featureFlag === "string") &&
  (value.entry === undefined || typeof value.entry === "string");

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function componentsOf(
  text: string | undefined,
): readonly Component[] | undefined {
  const parsed: unknown = text === undefined ? undefined : parseJson(text);
  const list: unknown = isRecord(parsed) ? parsed.components : undefined;
  if (!Array.isArray(list) || !list.every(isCatalogRecord)) {
    return undefined;
  }
  return list.flatMap((record) =>
    record.entry === undefined
      ? []
      : [
          {
            name: record.name,
            flag: record.featureFlag ?? NO_FEATURE_FLAG,
            entry: record.entry,
          },
        ],
  );
}

async function importsOfEach(
  sources: readonly string[],
  head: HeadSources,
): Promise<Map<string, readonly string[] | undefined>> {
  const pairs = await Promise.all(
    sources.map(async (path) => {
      const text = await head.read(path);
      const specs =
        text === undefined
          ? undefined
          : [...text.matchAll(SPECIFIER)].map((match) => match[1] ?? "");
      return [path, specs] as const;
    }),
  );
  return new Map(pairs);
}

export async function componentReaderOf(
  readBase: BaseFile,
  head: HeadSources,
): Promise<ComponentReader> {
  const components = componentsOf(await readBase(CATALOG_PATH));
  const sources = await head.list();
  const imports =
    sources === undefined
      ? new Map<string, readonly string[] | undefined>()
      : await importsOfEach(sources, head);
  return {
    components: () => components,
    sources: () => sources,
    importsOf: (path) => imports.get(path),
  };
}
