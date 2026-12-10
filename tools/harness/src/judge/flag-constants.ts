import { posix } from "node:path";
import type { ChangedFile } from "./diff.js";
import type { Api } from "./manifest-source.js";
import type { FlagConstant } from "./hints.js";
import { fileAt } from "./hostname-claims-tree.js";
import { mapLimited } from "./map-limited.js";
import { nonTestSources } from "./source-kind.js";

const EXPORTED_STRING =
  /^export const ([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=\s*(["'`])([^"'`\n]*)\2/gm;

export function flagConstants(text: string): FlagConstant[] {
  return [...text.matchAll(EXPORTED_STRING)].flatMap((m) =>
    m[1] === undefined || m[3] === undefined
      ? []
      : [{ name: m[1], flag: m[3] }],
  );
}

const HARNESS_SOURCE = /^tools\/harness\/src\/.+\.ts$/;

const IMPORT = /import\s*\{([^}]*)\}\s*from\s*["'](\.{1,2}\/[^"'\n]+)["']/g;

const REEXPORT = /export\s*\{([^}]*)\}\s*from\s*["'](\.{1,2}\/[^"'\n]+)["']/g;

const REEXPORT_ALL = /export\s*\*\s*from\s*["'](\.{1,2}\/[^"'\n]+)["']/g;

const READ_CONCURRENCY = 8;

const MAX_REEXPORT_DEPTH = 3;

interface Name {
  imported: string;
  local: string;
}

interface Binding extends Name {
  module: string;
}

function harnessModule(from: string, specifier: string): string | undefined {
  const path = posix
    .join(posix.dirname(from), specifier)
    .replace(/\.js$/, ".ts");
  return HARNESS_SOURCE.test(path) ? path : undefined;
}

function namesIn(list: string): Name[] {
  return list
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const [imported = "", local = imported] = part.split(/\s+as\s+/);
      return { imported, local };
    });
}

function bindingsOf(from: string, text: string): Binding[] {
  return [...text.matchAll(IMPORT)].flatMap((match) => {
    const module = harnessModule(from, match[2] ?? "");
    return module === undefined
      ? []
      : namesIn(match[1] ?? "").map((name) => ({ ...name, module }));
  });
}

async function exportsOf(
  api: Api,
  repo: string,
  mergeBase: string,
  module: string,
  depth: number,
): Promise<Map<string, string>> {
  const text = await fileAt(api, repo, module, mergeBase);
  if (text === undefined) {
    return new Map();
  }
  const exported = new Map(flagConstants(text).map((c) => [c.name, c.flag]));
  if (depth === 0) {
    return exported;
  }
  for (const match of text.matchAll(REEXPORT)) {
    const target = harnessModule(module, match[2] ?? "");
    if (target === undefined) {
      continue;
    }
    const reached = await exportsOf(api, repo, mergeBase, target, depth - 1);
    for (const { imported, local } of namesIn(match[1] ?? "")) {
      const flag = reached.get(imported);
      if (flag !== undefined) {
        exported.set(local, flag);
      }
    }
  }
  for (const match of text.matchAll(REEXPORT_ALL)) {
    const target = harnessModule(module, match[1] ?? "");
    if (target === undefined) {
      continue;
    }
    const reached = await exportsOf(api, repo, mergeBase, target, depth - 1);
    for (const [name, flag] of reached) {
      if (!exported.has(name)) {
        exported.set(name, flag);
      }
    }
  }
  return exported;
}

export async function harnessFlagConstantsOf(
  api: Api,
  repo: string,
  mergeBase: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<FlagConstant[]> {
  const sources = nonTestSources(files).filter(
    (f) => !f.deleted && HARNESS_SOURCE.test(f.path),
  );
  const bindings = (
    await mapLimited(sources, READ_CONCURRENCY, async (f) => {
      const text = await fileAt(api, repo, f.path, headSha);
      return text === undefined ? [] : bindingsOf(f.path, text);
    })
  ).flat();
  const modules = [...new Set(bindings.map((b) => b.module))];
  const exported = new Map(
    await mapLimited(
      modules,
      READ_CONCURRENCY,
      async (module) =>
        [
          module,
          await exportsOf(api, repo, mergeBase, module, MAX_REEXPORT_DEPTH),
        ] as const,
    ),
  );
  return bindings.flatMap(({ module, imported, local }) => {
    const flag = exported.get(module)?.get(imported);
    return flag === undefined ? [] : [{ name: local, flag }];
  });
}
