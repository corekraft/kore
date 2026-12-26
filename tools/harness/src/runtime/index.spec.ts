import { expect, it, vi } from "vitest";
import * as runtime from "./index.js";
import * as clock from "./clock.js";
import * as errors from "./errors.js";
import * as filesystem from "./filesystem.js";
import * as foreignCheckout from "./foreign-checkout.js";
import * as gitLocationCache from "./git-location-cache.js";
import * as hostRoot from "./host-root.js";
import * as hostLoad from "./host-load.js";
import * as links from "./links.js";
import * as lineStream from "./line-stream.js";
import * as ids from "./ids.js";
import * as mainRoot from "./main-root.js";
import * as processTable from "./process-table.js";
import * as repository from "./repository.js";
import * as root from "./root.js";
import * as runner from "./runner.js";
import * as stdin from "./stdin.js";

vi.mock("./clock.js");
vi.mock("./errors.js");
vi.mock("./filesystem.js");
vi.mock("./foreign-checkout.js");
vi.mock("./git-location-cache.js");
vi.mock("./links.js");
vi.mock("./line-stream.js");
vi.mock("./host-root.js");
vi.mock("./host-load.js");
vi.mock("./ids.js");
vi.mock("./main-root.js");
vi.mock("./process-table.js");
vi.mock("./repository.js");
vi.mock("./root.js");
vi.mock("./runner.js");
vi.mock("./stdin.js");

it("exposes exactly the runtime entry points", () => {
  expect(Object.keys(runtime).sort()).toEqual([
    "CommandError",
    "DEFAULT_REPOSITORY",
    "GitLocationCache",
    "ProcessLineStream",
    "ProcessRunner",
    "REPOSITORY_OPTIONS",
    "bundleCommit",
    "bundleMainRoot",
    "foreignCheckout",
    "hostLocksDirectory",
    "localDate",
    "mainRoot",
    "modelFamilyOf",
    "nodeArchiveFiles",
    "nodeFileSystem",
    "nodeLinks",
    "processTable",
    "readPower",
    "readRepository",
    "readStdin",
    "resolveRoot",
    "systemClock",
    "systemHostLoad",
    "systemIds",
    "withoutGitEnv",
  ]);
});

it("re-exports each entry point from the unit that defines it, unchanged", () => {
  expect(runtime.CommandError).toBe(errors.CommandError);
  expect(runtime.localDate).toBe(clock.localDate);
  expect(runtime.systemClock).toBe(clock.systemClock);
  expect(runtime.systemHostLoad).toBe(hostLoad.systemHostLoad);
  expect(runtime.systemIds).toBe(ids.systemIds);
  expect(runtime.nodeFileSystem).toBe(filesystem.nodeFileSystem);
  expect(runtime.nodeLinks).toBe(links.nodeLinks);
  expect(runtime.processTable).toBe(processTable.processTable);
  expect(runtime.ProcessRunner).toBe(runner.ProcessRunner);
  expect(runtime.GitLocationCache).toBe(gitLocationCache.GitLocationCache);
  expect(runtime.ProcessLineStream).toBe(lineStream.ProcessLineStream);
  expect(runtime.hostLocksDirectory).toBe(hostRoot.hostLocksDirectory);
  expect(runtime.mainRoot).toBe(mainRoot.mainRoot);
  expect(runtime.bundleMainRoot).toBe(mainRoot.bundleMainRoot);
  expect(runtime.withoutGitEnv).toBe(mainRoot.withoutGitEnv);
  expect(runtime.foreignCheckout).toBe(foreignCheckout.foreignCheckout);
  expect(runtime.resolveRoot).toBe(root.resolveRoot);
  expect(runtime.readStdin).toBe(stdin.readStdin);
  expect(runtime.DEFAULT_REPOSITORY).toBe(repository.DEFAULT_REPOSITORY);
  expect(runtime.REPOSITORY_OPTIONS).toBe(repository.REPOSITORY_OPTIONS);
  expect(runtime.readRepository).toBe(repository.readRepository);
});
