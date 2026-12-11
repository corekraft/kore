import { readFile, rename, writeFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommitFacts } from "./commit-facts-store.js";
import { openCommitFactsStore } from "./commit-facts-store.js";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(),
  readFile: vi.fn(),
  rename: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("node:path", () => ({ dirname: vi.fn() }));

const PATH = "state/host-update/commit-facts.json";
const TEMPORARY = `${PATH}.tmp`;
const INSTALLED = "a".repeat(40);
const OTHER_INSTALLED = "b".repeat(40);
const FIRST = "1".repeat(40);
const SECOND = "2".repeat(40);

const firstFacts: CommitFacts = {
  pullRequests: [{ base: "main", mergeCommitSha: FIRST, mergedBy: "judge" }],
  runs: [
    {
      job: "check",
      conclusion: "success",
      app: "github-actions",
      sha: FIRST,
      workflow: "ci.yml",
      event: "push",
      branch: "main",
    },
  ],
};
const secondFacts: CommitFacts = { pullRequests: [], runs: [] };

const missing = () => Object.assign(new Error("gone"), { code: "ENOENT" });

function storedFile(installed: string, commits: Record<string, CommitFacts>) {
  return JSON.stringify({ installed, commits });
}

function writtenText(): string {
  return vi.mocked(writeFile).mock.calls.at(-1)?.[1] as string;
}

describe("openCommitFactsStore", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readFile).mockRejectedValue(missing());
  });

  it("gives an empty store for a missing file", async () => {
    const store = await openCommitFactsStore(PATH, INSTALLED);
    expect(store.get(FIRST)).toBeUndefined();
  });

  it("reads back the facts that a put wrote, with no change", async () => {
    const writer = await openCommitFactsStore(PATH, INSTALLED);
    await writer.put(FIRST, firstFacts);

    vi.mocked(readFile).mockResolvedValue(writtenText());
    const reader = await openCommitFactsStore(PATH, INSTALLED);
    expect(reader.get(FIRST)).toEqual(firstFacts);
  });

  it("keeps the first entry when a put is for a different commit", async () => {
    const store = await openCommitFactsStore(PATH, INSTALLED);
    await store.put(FIRST, firstFacts);
    await store.put(SECOND, secondFacts);

    expect(store.get(FIRST)).toEqual(firstFacts);
    expect(store.get(SECOND)).toEqual(secondFacts);
  });

  it("writes through a temporary file and renames it over the store", async () => {
    const store = await openCommitFactsStore(PATH, INSTALLED);
    await store.put(FIRST, firstFacts);

    expect(writeFile).toHaveBeenCalledWith(TEMPORARY, expect.any(String));
    expect(writeFile).not.toHaveBeenCalledWith(PATH, expect.anything());
    expect(rename).toHaveBeenCalledWith(TEMPORARY, PATH);
  });

  it("gives an empty store when the file was written for another installed commit", async () => {
    vi.mocked(readFile).mockResolvedValue(
      storedFile(OTHER_INSTALLED, { [FIRST]: firstFacts }),
    );
    const store = await openCommitFactsStore(PATH, INSTALLED);
    expect(store.get(FIRST)).toBeUndefined();
  });

  it("gives nothing and writes no file when no commit is installed", async () => {
    const store = await openCommitFactsStore(PATH, undefined);
    await store.put(FIRST, firstFacts);

    expect(store.get(FIRST)).toBeUndefined();
    expect(writeFile).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
  });

  it("gives an empty store, with no error, for a file that is not JSON", async () => {
    vi.mocked(readFile).mockResolvedValue("not json{");
    const store = await openCommitFactsStore(PATH, INSTALLED);
    expect(store.get(FIRST)).toBeUndefined();
  });

  it("gives an empty store, with no error, for a file of the wrong shape", async () => {
    vi.mocked(readFile).mockResolvedValue(
      JSON.stringify({ installed: INSTALLED, commits: "nothing here" }),
    );
    const store = await openCommitFactsStore(PATH, INSTALLED);
    expect(store.get(FIRST)).toBeUndefined();
  });

  it("removes each commit that the keep list leaves out", async () => {
    vi.mocked(readFile).mockResolvedValue(
      storedFile(INSTALLED, { [FIRST]: firstFacts, [SECOND]: secondFacts }),
    );
    const store = await openCommitFactsStore(PATH, INSTALLED);
    await store.keep([FIRST]);

    expect(store.get(FIRST)).toEqual(firstFacts);
    expect(store.get(SECOND)).toBeUndefined();
    expect(Object.keys(JSON.parse(writtenText()).commits)).toEqual([FIRST]);
  });
});
