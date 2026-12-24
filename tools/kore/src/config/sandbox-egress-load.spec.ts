import { beforeEach, expect, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);
const path = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock("node:path", () => path);

import { loadSandboxEgressHosts } from "./sandbox-egress-load.js";

const list =
  "/repo/apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";

const failure = (code: string) =>
  Object.assign(new Error(`${code}: cannot open`), { code });

const listHolds = (content: string | Error) => {
  fs.readFile.mockImplementation(async (file: string) => {
    if (file !== list || content instanceof Error) {
      throw content instanceof Error ? content : failure("ENOENT");
    }
    return content;
  });
};

const load = (on: boolean) =>
  loadSandboxEgressHosts("/repo", {
    features: { "agent-runtime-service": on },
  });

beforeEach(() => {
  path.join.mockReset();
  path.join.mockImplementation((...parts: string[]) => parts.join("/"));
  fs.readFile.mockReset();
  listHolds("one.test\ntwo.test\n");
});

test("gives each line of the service's list while the service feature is on", async () => {
  listHolds("one.test\n\n  two-b.example.test  \r\n");

  expect(await load(true)).toEqual(["one.test", "two-b.example.test"]);
});

test.each([
  ["is off", { features: { "agent-runtime-service": false } }],
  ["is not declared", { features: {} }],
])(
  "gives no host, and reads no file, while the service feature %s",
  async (_, environment) => {
    expect(await loadSandboxEgressHosts("/repo", environment)).toBeUndefined();
    expect(fs.readFile).not.toHaveBeenCalled();
  },
);

test.each([
  ["is missing", failure("ENOENT")],
  ["cannot be read", failure("EACCES")],
  ["is empty", ""],
  ["holds only blank lines", "\n  \n"],
])("refuses a list that %s, and names the file", async (_, content) => {
  listHolds(content);

  await expect(load(true)).rejects.toThrow(list);
});

test.each([
  "*.example.test",
  "203.0.113.7",
  "example.test:443",
  "Example.test",
  "example.test.",
  "example",
])("refuses the line %s, and names it and the file", async (line) => {
  listHolds(`one.test\n${line}\n`);

  await expect(load(true)).rejects.toThrow(`${list} holds "${line}"`);
});
