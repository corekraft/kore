import { basename, dirname } from "node:path";

const files = new Map<string, string>();
const directories = new Set<string>();
let made = 0;

function noSuchFile(operation: string, path: string): Error {
  return Object.assign(
    new Error(`ENOENT: no such file or directory, ${operation} '${path}'`),
    { code: "ENOENT" },
  );
}

export const memoryFilesPromises = {
  mkdtemp: async (prefix: string): Promise<string> => {
    made += 1;
    const directory = `${prefix}${made}`;
    directories.add(directory);
    return directory;
  },
  writeFile: async (path: string, data: string): Promise<void> => {
    if (!directories.has(dirname(path))) {
      throw noSuchFile("open", path);
    }
    files.set(path, String(data));
  },
  readFile: async (path: string): Promise<string> => {
    const text = files.get(path);
    if (text === undefined) {
      throw noSuchFile("open", path);
    }
    return text;
  },
  rename: async (from: string, to: string): Promise<void> => {
    const text = files.get(from);
    if (text === undefined) {
      throw noSuchFile("rename", from);
    }
    files.delete(from);
    files.set(to, text);
  },
  readdir: async (directory: string): Promise<string[]> => {
    if (!directories.has(directory)) {
      throw noSuchFile("scandir", directory);
    }
    return [...files.keys()]
      .filter((path) => dirname(path) === directory)
      .map((path) => basename(path))
      .sort();
  },
  rm: async (
    path: string,
    options: { force?: boolean } = {},
  ): Promise<void> => {
    if (!files.delete(path) && options.force !== true) {
      throw noSuchFile("rm", path);
    }
  },
};
