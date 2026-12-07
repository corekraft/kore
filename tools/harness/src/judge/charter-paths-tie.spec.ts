import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) =>
  readFileSync(join(import.meta.dirname, file), "utf8");

const BLOCK = /CHARTER_PATHS: readonly RegExp\[\] = \[([\s\S]*?)\n\];/;
const LITERAL = /^\s*(\/.*\/),?\s*$/;

function patternsIn(source: string): string[] {
  const block = BLOCK.exec(source)?.[1] ?? "";
  return block
    .split("\n")
    .map((line) => LITERAL.exec(line)?.[1])
    .filter((pattern): pattern is string => pattern !== undefined);
}

describe("charter-paths.ts copies the three charter patterns of the gate in charter.ts", () => {
  it("finds three patterns in each file, so neither list is read as empty", () => {
    expect(patternsIn(read("charter.ts"))).toHaveLength(3);
    expect(patternsIn(read("charter-paths.ts"))).toHaveLength(3);
  });

  it("has each of the gate's patterns exactly as the copy has it", () => {
    expect(patternsIn(read("charter-paths.ts"))).toEqual(
      patternsIn(read("charter.ts")),
    );
  });
});
