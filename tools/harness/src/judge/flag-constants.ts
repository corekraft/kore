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

const READ_CONCURRENCY = 8;

interface Binding {
  module: string;
  imported: string;
  local: string;
}

function harnessModule(from: string, specifier: string): string | undefined {
  const path = posix
    .join(posix.dirname(from), specifier)
    .replace(/\.js$/, ".ts");
  return HARNESS_SOURCE.test(path) ? path : undefined;
}

function bindingsOf(from: string, text: string): Binding[] {
  return [...text.matchAll(IMPORT)].flatMap((match) => {
    const module = harnessModule(from, match[2] ?? "");
    if (module === undefined) {
      return [];
    }
    return (match[1] ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => {
        const [imported = "", local = imported] = part.split(/\s+as\s+/);
        return { module, imported, local };
      });
  });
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
    await mapLimited(modules, READ_CONCURRENCY, async (module) => {
      const text = await fileAt(api, repo, module, mergeBase);
      const constants = new Map(
        flagConstants(text ?? "").map((c) => [c.name, c.flag]),
      );
      return [module, constants] as const;
    }),
  );
  return bindings.flatMap(({ module, imported, local }) => {
    const flag = exported.get(module)?.get(imported);
    return flag === undefined ? [] : [{ name: local, flag }];
  });
}
