import { vi } from "vitest";
import type { IdeaRepository } from "../idea/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { VerdictConfigMapClient } from "./verdict-configmap-writer.js";
import type { ConfigMapManifest } from "./verdict-configmap.js";

export function errno(code: string, message = code): NodeJS.ErrnoException {
  return Object.assign(new Error(message), { code });
}

const unused = (name: string) => (): Promise<never> =>
  Promise.reject(new Error(`${name} is not used by this unit`));

export function fakeFileSystem(
  files: Record<string, string> = {},
  overrides: Partial<FileSystem> = {},
): FileSystem {
  const children = (dir: string): string[] => {
    const names = Object.keys(files)
      .filter((path) => path.startsWith(`${dir}/`))
      .map((path) => path.slice(dir.length + 1).split("/")[0] ?? "");
    return [...new Set(names)];
  };
  const base: FileSystem = {
    readLines: vi.fn<FileSystem["readLines"]>(),
    readFile: (path) =>
      path in files
        ? Promise.resolve(files[path] ?? "")
        : Promise.reject(errno("ENOENT")),
    exists: (path) => Promise.resolve(path in files),
    readdir: (dir) =>
      children(dir).length > 0
        ? Promise.resolve(children(dir))
        : Promise.reject(errno("ENOENT")),
    writeFile: unused("writeFile"),
    createFile: unused("createFile"),
    appendFile: unused("appendFile"),
    remove: unused("remove"),
    readlink: unused("readlink"),
    mtimeMs: unused("mtimeMs"),
    isDirectory: unused("isDirectory"),
    readHead: unused("readHead"),
    readFrom: unused("readFrom"),
    hasGlobMatch: unused("hasGlobMatch"),
  };
  return { ...base, ...overrides };
}

export interface FakeIdea {
  number: string;
  path: string;
  text: string;
}

export function fakeRepository(ideas: FakeIdea[]): IdeaRepository {
  const repository = {
    list: () =>
      Promise.resolve(ideas.map(({ number, path }) => ({ number, path }))),
    source: (record: { path: string }) =>
      Promise.resolve(ideas.find((i) => i.path === record.path)?.text ?? ""),
  };
  return repository as unknown as IdeaRepository;
}

export function fakeConfigMapClient(failure?: Error): {
  client: VerdictConfigMapClient;
  created: ConfigMapManifest[];
} {
  const created: ConfigMapManifest[] = [];
  const client: VerdictConfigMapClient = {
    createConfigMap: (manifest) => {
      if (failure !== undefined) {
        return Promise.reject(failure);
      }
      if (created.some((m) => m.metadata.name === manifest.metadata.name)) {
        return Promise.resolve("exists");
      }
      created.push(manifest);
      return Promise.resolve("created");
    },
  };
  return { client, created };
}
