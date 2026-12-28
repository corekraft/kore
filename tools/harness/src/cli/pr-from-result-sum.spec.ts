import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sumOf, type SumFile } from "./pr-from-result-sum.js";

const BASE = "4bee0b200f93f911e2d812d923476c4a3845a0cf";
const TICKET = 9304;
const MODE = "100644";

const hex = (text: string | Buffer): string =>
  createHash("sha256").update(text).digest("hex");

const written = (path: string, text: string): SumFile => ({
  path,
  content: Buffer.from(text),
});

it("sums the files of a result in the order of their paths, with each file's mode and content", () => {
  const files = [
    written("docs/b.md", "second\n"),
    written("docs/a.md", "first\n"),
  ];
  const lines = [
    `docs/a.md\0${MODE}\0${hex("first\n")}\n`,
    `docs/b.md\0${MODE}\0${hex("second\n")}\n`,
  ];

  expect(sumOf(TICKET, BASE, files)).toBe(
    hex(`${TICKET}\n${BASE}\n${lines.join("")}`),
  );
});

it("sums a deleted file as its path and the word deleted, not as a content line", () => {
  const files: SumFile[] = [{ path: "docs/old.md", deleted: true }];

  expect(sumOf(TICKET, BASE, files)).toBe(
    hex(`${TICKET}\n${BASE}\ndocs/old.md\0deleted\n`),
  );
});

it("gives another sum when one byte of a file changes", () => {
  expect(sumOf(TICKET, BASE, [written("docs/a.md", "first\n")])).not.toBe(
    sumOf(TICKET, BASE, [written("docs/a.md", "first!\n")]),
  );
});

describe("the sum of a result against its files", () => {
  it("is the same whatever order the files come in", () => {
    const one = written("docs/a.md", "first\n");
    const two = written("docs/b.md", "second\n");

    expect(sumOf(TICKET, BASE, [two, one])).toBe(
      sumOf(TICKET, BASE, [one, two]),
    );
  });
});
