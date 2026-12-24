import { beforeEach, expect, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);
const path = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock("node:path", () => path);

import { loadSandboxEgressHosts } from "./sandbox-egress-load.js";

const list =
  "/repo/apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";
const state = "/repo/infra/environments/nonprod/flags/agent-runtime.json";

const failure = (code: string) =>
  Object.assign(new Error(`${code}: cannot open`), { code });

let files: Record<string, string | Error>;

const flag = (on: boolean) =>
  JSON.stringify({ flags: { "agent-runtime.substrate": on } });

const load = () => loadSandboxEgressHosts("/repo", "nonprod");

beforeEach(() => {
  path.join.mockReset();
  path.join.mockImplementation((...parts: string[]) => parts.join("/"));
  files = { [state]: flag(true), [list]: "one.test\ntwo.test\n" };
  fs.readFile.mockReset();
  fs.readFile.mockImplementation(async (file: string) => {
    const content = files[file] ?? failure("ENOENT");
    if (content instanceof Error) {
      throw content;
    }
    return content;
  });
});

test("gives each line of the service's list while the service flag is on", async () => {
  files[list] = "one.test\n\n  two.test  \r\n";

  expect(await load()).toEqual(["one.test", "two.test"]);
});

test.each([
  ["the flag is off", flag(false)],
  ["the state does not name the flag", JSON.stringify({ flags: {} })],
  ["the environment has no flag state", undefined],
])("gives no host, and does not read the list, when %s", async (_, content) => {
  delete files[state];
  if (content !== undefined) {
    files[state] = content;
  }

  expect(await load()).toBeUndefined();
  expect(fs.readFile).not.toHaveBeenCalledWith(list, "utf8");
});

test.each([
  ["is missing", failure("ENOENT")],
  ["cannot be read", failure("EACCES")],
  ["is empty", ""],
  ["holds only blank lines", "\n  \n"],
])("refuses a list that %s, and names the file", async (_, content) => {
  files[list] = content;

  await expect(load()).rejects.toThrow(list);
});

test.each([
  ["cannot be read", failure("EACCES")],
  ["is not JSON", "{"],
])("refuses a flag state that %s, and names the file", async (_, content) => {
  files[state] = content;

  await expect(load()).rejects.toThrow(state);
});
