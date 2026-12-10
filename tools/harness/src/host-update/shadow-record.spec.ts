import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RECORD_LIMIT,
  appendShadowLine,
  type ShadowLine,
} from "./shadow-record.js";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(),
  readFile: vi.fn(),
  rename: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("node:path", () => ({ dirname: vi.fn() }));

const PATH = "state/host-update/shadow.jsonl";
const TEMPORARY = `${PATH}.tmp`;

const line: ShadowLine = {
  time: "2026-12-10T10:00:00Z",
  installed: null,
  applied: null,
  head: "b".repeat(40),
  stopSwitch: "clear",
  verdict: "current",
  reasons: [],
  held: [],
  heldCount: 0,
  apply: [],
};
const encoded = JSON.stringify(line);

const missing = () => Object.assign(new Error("gone"), { code: "ENOENT" });

function recordHolding(count: number): string {
  return Array.from({ length: count }, (_, index) => `line-${index}`).join(
    "\n",
  );
}

function writtenText(): string {
  return vi.mocked(writeFile).mock.calls[0]?.[1] as string;
}

describe("appendShadowLine", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(dirname).mockReturnValue("state/host-update");
    vi.mocked(readFile).mockRejectedValue(missing());
  });

  it("writes one line into a missing record file", async () => {
    await appendShadowLine(PATH, line);
    expect(writtenText()).toBe(`${encoded}\n`);
  });

  it("returns the encoded line", async () => {
    await expect(appendShadowLine(PATH, line)).resolves.toBe(encoded);
  });

  it("creates the folder of the record file before writing it", async () => {
    await appendShadowLine(PATH, line);
    expect(dirname).toHaveBeenCalledWith(PATH);
    expect(mkdir).toHaveBeenCalledWith("state/host-update", {
      recursive: true,
    });
  });

  it("keeps the last 2000 lines and drops the oldest when the record is full", async () => {
    vi.mocked(readFile).mockResolvedValue(recordHolding(RECORD_LIMIT));
    await appendShadowLine(PATH, line);
    const lines = writtenText().trimEnd().split("\n");
    expect(RECORD_LIMIT).toBe(2000);
    expect(lines).toHaveLength(2000);
    expect(lines[0]).toBe("line-1");
    expect(lines[lines.length - 1]).toBe(encoded);
  });

  it("keeps a record below the limit whole and adds the new line after it", async () => {
    vi.mocked(readFile).mockResolvedValue("line-0\nline-1\n");
    await appendShadowLine(PATH, line);
    expect(writtenText()).toBe(`line-0\nline-1\n${encoded}\n`);
  });

  it("drops empty lines from the record before it writes", async () => {
    vi.mocked(readFile).mockResolvedValue("line-0\n\n   \nline-1\n");
    await appendShadowLine(PATH, line);
    expect(writtenText()).toBe(`line-0\nline-1\n${encoded}\n`);
  });

  it("writes the temporary file, then renames it into place", async () => {
    await appendShadowLine(PATH, line);
    expect(writeFile).toHaveBeenCalledWith(TEMPORARY, `${encoded}\n`);
    expect(rename).toHaveBeenCalledWith(TEMPORARY, PATH);
    expect(vi.mocked(writeFile).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(rename).mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("rethrows a read error that is not a missing file, and writes nothing", async () => {
    const denied = Object.assign(new Error("denied"), { code: "EACCES" });
    vi.mocked(readFile).mockRejectedValue(denied);
    await expect(appendShadowLine(PATH, line)).rejects.toBe(denied);
    expect(writeFile).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
  });
});
