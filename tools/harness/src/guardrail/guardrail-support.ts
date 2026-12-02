import { vi } from "vitest";
import type {
  CliDeps,
  Clock,
  FileSystem,
  IdSource,
  Runner,
} from "../runtime/index.js";

export function fakeFileSystem() {
  const readFile = vi.fn<FileSystem["readFile"]>();
  const writeFile = vi.fn<FileSystem["writeFile"]>();
  const fs: FileSystem = {
    readLines: vi.fn<FileSystem["readLines"]>(),
    readFile,
    writeFile,
    createFile: vi.fn<FileSystem["createFile"]>(),
    appendFile: vi.fn<FileSystem["appendFile"]>(),
    exists: vi.fn<FileSystem["exists"]>(),
    readdir: vi.fn<FileSystem["readdir"]>(),
    remove: vi.fn<FileSystem["remove"]>(),
    readlink: vi.fn<FileSystem["readlink"]>(),
    mtimeMs: vi.fn<FileSystem["mtimeMs"]>(),
    isDirectory: vi.fn<FileSystem["isDirectory"]>(),
    readHead: vi.fn<FileSystem["readHead"]>(),
    readFrom: vi.fn<FileSystem["readFrom"]>(),
    hasGlobMatch: vi.fn<FileSystem["hasGlobMatch"]>(),
  };
  return { fs, readFile, writeFile };
}

export function fakeDeps() {
  const { fs, readFile, writeFile } = fakeFileSystem();
  const runner: Runner = { run: vi.fn<Runner["run"]>() };
  const clock: Clock = {
    now: vi.fn<Clock["now"]>(),
    sleep: vi.fn<Clock["sleep"]>(),
  };
  const ids: IdSource = { next: vi.fn<IdSource["next"]>() };
  const root = vi.fn<CliDeps["root"]>().mockResolvedValue("/repo");
  const stdin = vi.fn<CliDeps["stdin"]>().mockResolvedValue("");
  const stdout = vi.fn<CliDeps["stdout"]>();
  const stderr = vi.fn<CliDeps["stderr"]>();
  const deps: CliDeps = {
    runner,
    clock,
    fs,
    root,
    ids,
    env: {},
    cwd: "/work/tree",
    stdin,
    stdout,
    stderr,
  };
  return { deps, readFile, writeFile, stdout, stderr, root };
}
