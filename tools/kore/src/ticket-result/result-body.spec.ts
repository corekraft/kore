import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readResult } from "./result-body.js";
import {
  MIB,
  digestOf,
  resultOf,
  type Entry,
} from "./ticket-result.fixtures.js";

let root = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "result-body-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function readBody(body: unknown) {
  const file = join(root, "result.json");
  await writeFile(file, typeof body === "string" ? body : JSON.stringify(body));
  return readResult(file);
}

test("reads a result whose digest matches its files, and orders the files by path", async () => {
  const files: Entry[] = [
    { path: "docs/y.md", text: "y" },
    { path: "docs/x.md", text: "x" },
  ];
  const { body, digest } = await readBody(resultOf(files));
  expect(digest).toBe(digestOf(files));
  expect(body.ticket).toBe(1234);
  expect(body.files.map((item) => item.path)).toEqual([
    "docs/x.md",
    "docs/y.md",
  ]);
});

test("refuses a digest that does not match the files", async () => {
  await expect(
    readBody(
      resultOf([{ path: "docs/x.md", text: "x" }], { digest: "0".repeat(64) }),
    ),
  ).rejects.toThrow(/does not match its files/);
});

test("refuses a file that is not JSON", async () => {
  await expect(readBody("{")).rejects.toThrow(/not JSON/);
});

test.each([
  ["a base that is not a full commit id", { base: "abc" }, /40-character/],
  ["a ticket that is not a positive number", { ticket: 0 }, /positive whole/],
  ["a digest that is not 64 hex characters", { digest: "xyz" }, /64 hex/],
  [
    "a named path that is not a path of the files",
    { named: ["docs/y.md"] },
    /named list/,
  ],
  [
    "a named path listed twice",
    { named: ["docs/x.md", "docs/x.md"] },
    /named list/,
  ],
])("refuses %s", async (_label, overrides, message) => {
  await expect(
    readBody(resultOf([{ path: "docs/x.md", text: "x" }], overrides)),
  ).rejects.toThrow(message);
});

test("accepts a named list that names some of the files, or none, since the check names only the files it shows the reader", async () => {
  const files: Entry[] = [
    { path: "docs/x.md", text: "x" },
    { path: "docs/y.md", text: "y" },
  ];
  const some = await readBody(resultOf(files, { named: ["docs/y.md"] }));
  const none = await readBody(resultOf(files, { named: [] }));
  expect(some.body.named).toEqual(["docs/y.md"]);
  expect(none.body.named).toEqual([]);
});

test("refuses a result that lists no file", async () => {
  await expect(readBody(resultOf([]))).rejects.toThrow(/lists no file/);
});

test("refuses a path that is listed twice", async () => {
  const files = [
    { path: "docs/x.md", text: "x" },
    { path: "docs/x.md", text: "y" },
  ];
  await expect(readBody(resultOf(files))).rejects.toThrow(/twice/);
});

test.each([
  ["a path outside docs/", "notes/x.md", /below docs\//],
  ["a file that is not Markdown", "docs/x.txt", /\.md file/],
  ["a path below docs/agents/", "docs/agents/x.md", /docs\/agents\//],
  [
    "AGENTS.md in another letter case",
    "docs/Agents.md",
    /AGENTS\.md or CLAUDE/,
  ],
  ["a control character", "docs/x\u0001.md", /control character/],
  ["a .. part", "docs/../x.md", /\.\. part/],
  ["an empty part", "docs//x.md", /empty or \. part/],
])("refuses %s", async (_label, path, message) => {
  await expect(readBody(resultOf([{ path, text: "x" }]))).rejects.toThrow(
    message,
  );
});

test("refuses a mode other than 100644", async () => {
  await expect(
    readBody(resultOf([{ path: "docs/x.md", text: "x", mode: "120000" }])),
  ).rejects.toThrow(/mode is not 100644/);
});

test("refuses a file over 1 MiB", async () => {
  await expect(
    readBody(resultOf([{ path: "docs/big.md", text: "x".repeat(MIB + 1) }])),
  ).rejects.toThrow(/over 1 MiB/);
});

test("refuses more than 200 files", async () => {
  const files = Array.from({ length: 201 }, (_, index) => ({
    path: `docs/n${index}.md`,
    text: "x",
  }));
  await expect(readBody(resultOf(files))).rejects.toThrow(/limit is 200/);
});

test("refuses more than 5 MiB in total", async () => {
  const files = Array.from({ length: 6 }, (_, index) => ({
    path: `docs/p${index}.md`,
    text: "x".repeat(MIB),
  }));
  await expect(readBody(resultOf(files))).rejects.toThrow(/5 MiB/);
});
