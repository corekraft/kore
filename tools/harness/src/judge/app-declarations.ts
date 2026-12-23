import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import { fileAt, foldersAt } from "./hostname-claims-tree.js";
import type { Api } from "./manifest-source.js";

export const APP_MANIFEST = /^apps\/[^/]+\/flags\.yaml$/;

export type AppDeclarations = ReadonlyMap<string, readonly unknown[]>;

interface Declared {
  name: string;
  off: unknown;
}

function flagList(text: string): unknown[] | undefined {
  try {
    const flags = (JSON.parse(text) as { flags?: unknown } | null)?.flags;
    return Array.isArray(flags) ? flags : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function declaredIn(text: string | undefined, path: string): Declared[] {
  if (text === undefined) {
    return [];
  }
  const flags = flagList(text);
  if (flags === undefined) {
    throw new JudgeError(
      `${path} is not a JSON object with a flags list, so its flags cannot be read. Write the file in JSON syntax with a flags list, then rerun.`,
    );
  }
  return flags.flatMap((entry) => {
    const flag = (entry ?? {}) as { name?: unknown; default?: unknown };
    return typeof flag.name === "string"
      ? [{ name: flag.name, off: flag.default }]
      : [];
  });
}

export async function appDeclarations(
  api: Api,
  repo: string,
  { mergeBase, headSha }: { mergeBase: string; headSha: string },
  files: readonly ChangedFile[],
): Promise<AppDeclarations> {
  const touched = new Set(
    files
      .flatMap((f) => [f.path, f.previousPath])
      .filter((path) => APP_MANIFEST.test(path)),
  );
  const apps = await foldersAt(api, repo, "apps", mergeBase);
  const paths = new Set([
    ...apps.map((app) => `apps/${app}/flags.yaml`),
    ...touched,
  ]);
  const manifests = await Promise.all(
    [...paths].map(async (path) => {
      const before = declaredIn(await fileAt(api, repo, path, mergeBase), path);
      const after = touched.has(path)
        ? declaredIn(await fileAt(api, repo, path, headSha), path)
        : before;
      return { before, after };
    }),
  );
  const declared = new Map<string, unknown[]>();
  for (const { before, after } of manifests) {
    for (const { name, off } of after) {
      const earlier = before.filter((flag) => flag.name === name);
      declared.set(name, [off, ...earlier.map((flag) => flag.off)]);
    }
  }
  return declared;
}
