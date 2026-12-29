import type { StateFiles } from "./openbao-local-login-state.js";

export interface MemoryFiles extends StateFiles {
  texts: Map<string, string>;
  directories: Set<string>;
  removed: string[];
}

export function memoryFiles(texts: Record<string, string> = {}): MemoryFiles {
  const files: MemoryFiles = {
    texts: new Map(Object.entries(texts)),
    directories: new Set(),
    removed: [],
    exists: async (path) =>
      files.texts.has(path) || files.directories.has(path),
    read: async (path) => {
      const found = files.texts.get(path);
      if (found === undefined) {
        throw new Error(`no file ${path}`);
      }
      return found;
    },
    write: async (path, body) => {
      files.texts.set(path, body);
    },
    makeDirectory: async (path) => {
      files.directories.add(path);
    },
    remove: async (path) => {
      files.removed.push(path);
      for (const [key] of files.texts) {
        if (key === path || key.startsWith(`${path}/`)) {
          files.texts.delete(key);
        }
      }
      files.directories.delete(path);
    },
  };
  return files;
}
