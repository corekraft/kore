import { expect, it, vi } from "vitest";
import { IdentityCheck, type IdentityComparer } from "./identity-check.js";

const base = "a".repeat(40);
const head = "b".repeat(40);
const before = "c".repeat(40);
const after = "d".repeat(40);

it("checks both committed blobs with the matching comparer and reports every unproven path", () => {
  const run = vi
    .fn<(command: string, args: string[], input?: string) => string>()
    .mockReturnValueOnce(`${base}\n`)
    .mockReturnValueOnce(`${head}\n`)
    .mockReturnValueOnce(
      `:100644 100644 ${before} ${after} M\0some path.yml\0` +
        `:100644 100644 ${before} ${after} M\0changed.sh\0` +
        `:000000 100644 ${"0".repeat(40)} ${after} A\0added.yml\0`,
    )
    .mockReturnValueOnce("name: cat # note\n")
    .mockReturnValueOnce("name: cat\n");
  const matches = vi.fn((path: string) => path.endsWith(".yml"));
  const compare = vi.fn<IdentityComparer["compare"]>(
    (_change, { readBlob }) => {
      expect(readBlob(before)).toBe("name: cat # note\n");
      expect(readBlob(after)).toBe("name: cat\n");
      return null;
    },
  );
  expect(
    new IdentityCheck(run, [{ matches, compare }]).check("base", "head"),
  ).toEqual({
    checked: 3,
    failures: [
      { path: "changed.sh", reason: "no identity comparer for this path" },
      {
        path: "added.yml",
        reason: "not a content-only change to an existing regular file",
      },
    ],
  });
  expect(compare.mock.calls).toEqual([
    [
      { path: "some path.yml", before, after },
      { base, head, readBlob: expect.any(Function) },
    ],
  ]);
  expect(run.mock.calls.slice(-2)).toEqual([
    ["git", ["--no-replace-objects", "cat-file", "blob", before]],
    ["git", ["--no-replace-objects", "cat-file", "blob", after]],
  ]);
});

it("keeps checking after a comparer reports a difference or cannot parse a file", () => {
  const run = vi
    .fn()
    .mockReturnValueOnce(base)
    .mockReturnValueOnce(head)
    .mockReturnValueOnce(
      `:100644 100644 ${before} ${after} M\0bad.yml\0:100644 100644 ${before} ${after} M\0changed.yml\0`,
    );
  const compare = vi
    .fn()
    .mockImplementationOnce(() => {
      throw new Error("parse failed");
    })
    .mockReturnValueOnce("parsed values differ");
  const matches = vi.fn().mockReturnValue(true);
  expect(
    new IdentityCheck(run, [{ matches, compare }]).check("base", "head"),
  ).toEqual({
    checked: 2,
    failures: [
      { path: "bad.yml", reason: "parse failed" },
      { path: "changed.yml", reason: "parsed values differ" },
    ],
  });
});
