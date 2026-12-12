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

const EXPORT_ALL = /export\s*\*\s*from\s*["'](\.{1,2}\/[^"'\n]+)["']/g;

const READ_CONCURRENCY = 8;

const MAX_REEXPORT_DEPTH = 3;

interface Binding {
  module: string;
  name: string;
}

interface ExplicitReexport {
  target: string;
  listed: string[];
}

type Read = (path: string, sha: string) => Promise<string | undefined>;

function harnessModule(from: string, specifier: string): string | undefined {
  const path = posix
    .join(posix.dirname(from), specifier)
    .replace(/\.js$/, ".ts");
  return HARNESS_SOURCE.test(path) ? path : undefined;
}

function namesIn(list: string): string[] {
  return list
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !part.includes(" as "));
}

function bindingsOf(from: string, text: string): Binding[] {
  return [...text.matchAll(IMPORT)].flatMap((match) => {
    const module = harnessModule(from, match[2] ?? "");
    return module === undefined
      ? []
      : namesIn(match[1] ?? "").map((name) => ({ module, name }));
  });
}

function throttled<A extends unknown[], R>(
  limit: number,
  run: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (...args) => {
    if (active < limit) {
      active += 1;
    } else {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    try {
      return await run(...args);
    } finally {
      const next = waiting.shift();
      if (next === undefined) {
        active -= 1;
      } else {
        next();
      }
    }
  };
}

function readOnce(api: Api, repo: string): Read {
  const fetch = throttled(READ_CONCURRENCY, (path: string, sha: string) =>
    fileAt(api, repo, path, sha),
  );
  const reads = new Map<string, Promise<string | undefined>>();
  return (path, sha) => {
    const key = `${sha}:${path}`;
    const cached = reads.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const read = fetch(path, sha);
    reads.set(key, read);
    return read;
  };
}

function explicitReexportsOf(module: string, text: string): ExplicitReexport[] {
  return [...text.matchAll(REEXPORT)].flatMap((match) => {
    const target = harnessModule(module, match[2] ?? "");
    return target === undefined
      ? []
      : [{ target, listed: namesIn(match[1] ?? "") }];
  });
}

async function reachedThrough(
  read: Read,
  mergeBase: string,
  targets: readonly { target: string; names: readonly string[] }[],
  depth: number,
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const reached = await mapLimited(
    targets,
    READ_CONCURRENCY,
    ({ target, names }) => flagsOf(read, mergeBase, target, names, depth),
  );
  for (const flags of reached) {
    for (const [name, flag] of flags) {
      found.set(name, flag);
    }
  }
  return found;
}

function starTargetsOf(module: string, text: string): string[] {
  return [...text.matchAll(EXPORT_ALL)].flatMap((match) => {
    const target = harnessModule(module, match[1] ?? "");
    return target === undefined ? [] : [target];
  });
}

async function starReachOf(
  read: Read,
  mergeBase: string,
  targets: readonly string[],
  names: readonly string[],
  depth: number,
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  let unresolved = names;
  for (const target of targets) {
    if (unresolved.length === 0) {
      break;
    }
    const reached = await flagsOf(read, mergeBase, target, unresolved, depth);
    for (const [name, flag] of reached) {
      found.set(name, flag);
    }
    unresolved = unresolved.filter((name) => !found.has(name));
  }
  return found;
}

async function flagsOf(
  read: Read,
  mergeBase: string,
  module: string,
  names: readonly string[],
  depth: number,
): Promise<Map<string, string>> {
  const text = await read(module, mergeBase);
  if (text === undefined) {
    return new Map();
  }
  const declared = new Map(flagConstants(text).map((c) => [c.name, c.flag]));
  const found = new Map<string, string>();
  for (const name of names) {
    const flag = declared.get(name);
    if (flag !== undefined) {
      found.set(name, flag);
    }
  }
  const open = names.filter((name) => !found.has(name));
  if (depth === 0 || open.length === 0) {
    return found;
  }
  const lists = explicitReexportsOf(module, text);
  const explicit = await reachedThrough(
    read,
    mergeBase,
    lists
      .filter(({ listed }) => listed.some((name) => open.includes(name)))
      .map(({ target, listed }) => ({
        target,
        names: open.filter((name) => listed.includes(name)),
      })),
    depth - 1,
  );
  for (const [name, flag] of explicit) {
    found.set(name, flag);
  }
  const named = new Set(lists.flatMap(({ listed }) => listed));
  const unnamed = open.filter((name) => !found.has(name) && !named.has(name));
  const star = await starReachOf(
    read,
    mergeBase,
    starTargetsOf(module, text),
    unnamed,
    depth - 1,
  );
  for (const [name, flag] of star) {
    found.set(name, flag);
  }
  return found;
}

export async function harnessFlagConstantsOf(
  api: Api,
  repo: string,
  mergeBase: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<FlagConstant[]> {
  const read = readOnce(api, repo);
  const sources = nonTestSources(files).filter(
    (f) => !f.deleted && HARNESS_SOURCE.test(f.path),
  );
  const bindings = (
    await mapLimited(sources, READ_CONCURRENCY, async (f) => {
      const text = await read(f.path, headSha);
      return text === undefined ? [] : bindingsOf(f.path, text);
    })
  ).flat();
  const needed = new Map<string, string[]>();
  for (const { module, name } of bindings) {
    const names = needed.get(module) ?? [];
    needed.set(module, names.includes(name) ? names : [...names, name]);
  }
  const reached = new Map(
    await mapLimited(
      [...needed],
      READ_CONCURRENCY,
      async ([module, names]) =>
        [
          module,
          await flagsOf(read, mergeBase, module, names, MAX_REEXPORT_DEPTH),
        ] as const,
    ),
  );
  return bindings.flatMap(({ module, name }) => {
    const flag = reached.get(module)?.get(name);
    return flag === undefined ? [] : [{ name, flag }];
  });
}
