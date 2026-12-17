import { randomUUID } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { withJournal } from "./journal.js";
import { appendedEntries, errno, OP, ROOT } from "./journal-support.js";
import { withKnownSecrets } from "./known-secrets.js";
import { secretOutputOn } from "./secret-output-flag.js";
import { fakeRunner } from "./runtime-support.js";

vi.mock("node:crypto");
vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("./secret-output-flag.js", () => ({ secretOutputOn: vi.fn() }));

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(randomUUID).mockReturnValue(OP);
  vi.mocked(readFile).mockRejectedValue(errno("ENOENT"));
  vi.mocked(appendFile).mockResolvedValue(undefined);
  vi.mocked(secretOutputOn).mockResolvedValue(true);
});

test("a known secret value stays in the journal while the secret-output-check flag is off", async () => {
  vi.mocked(secretOutputOn).mockResolvedValue(false);
  const { runner } = fakeRunner();
  await withKnownSecrets(["kv-known-value"], () =>
    withJournal(
      { root: ROOT, environment: "local", command: "x" },
      runner,
      async (journaled) => {
        await journaled.run("tool", ["login", "kv-known-value"]);
      },
    ),
  );
  expect(JSON.stringify(appendedEntries())).toContain("kv-known-value");
});

test("a known secret value is redacted from a journaled argument", async () => {
  const { runner } = fakeRunner();
  await withKnownSecrets(["kv-known-value"], () =>
    withJournal(
      { root: ROOT, environment: "local", command: "x" },
      runner,
      async (journaled) => {
        await journaled.run("tool", ["login", "kv-known-value"]);
      },
    ),
  );
  expect(appendedEntries()[1]).toMatchObject({
    args: ["login", "<redacted>"],
  });
  expect(JSON.stringify(appendedEntries())).not.toContain("kv-known-value");
});

test("a known secret value is redacted from a journaled error", async () => {
  const { runner } = fakeRunner();
  await withKnownSecrets(["kv-known-value"], () =>
    expect(
      withJournal(
        { root: ROOT, environment: "local", command: "x" },
        runner,
        async () => {
          throw new Error("cannot reach kv-known-value");
        },
      ),
    ).rejects.toThrow(),
  );
  expect(appendedEntries()[1]).toMatchObject({
    error: "cannot reach <redacted>",
  });
});
