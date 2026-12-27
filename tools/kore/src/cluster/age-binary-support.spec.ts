import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ageBinaryMode, binaryOnPath } from "./age-binary-support.js";

const BOTH = () => true;
const NEITHER = () => false;
const ONLY_AGE = (name: string) => name === "age";
const ONLY_KEYGEN = (name: string) => name === "age-keygen";

describe("ageBinaryMode", () => {
  it("runs the round trip when age and age-keygen are both on the PATH", () => {
    expect(ageBinaryMode({}, BOTH)).toBe("run");
    expect(ageBinaryMode({ CI: "true" }, BOTH)).toBe("run");
  });

  it("skips outside CI when age is absent", () => {
    expect(ageBinaryMode({}, NEITHER)).toBe("skip");
  });

  it("refuses to skip in CI when age is absent, and names the missing tools", () => {
    expect(() => ageBinaryMode({ CI: "true" }, NEITHER)).toThrow(
      /age, age-keygen.*install_args/s,
    );
  });

  it("refuses outside CI when age is present but age-keygen is absent", () => {
    expect(() => ageBinaryMode({}, ONLY_AGE)).toThrow(/age-keygen/);
  });

  it("refuses in CI when only age-keygen is present", () => {
    expect(() => ageBinaryMode({ CI: "true" }, ONLY_KEYGEN)).toThrow(/age/);
  });
});

describe("binaryOnPath", () => {
  let dir = "";
  let savedPath: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "age-guard-"));
    savedPath = process.env.PATH;
    process.env.PATH = dir;
  });

  afterEach(() => {
    process.env.PATH = savedPath;
    rmSync(dir, { recursive: true, force: true });
  });

  it("finds an executable file in a PATH directory", () => {
    const file = join(dir, "fake-age");
    writeFileSync(file, "");
    chmodSync(file, 0o755);
    expect(binaryOnPath("fake-age")).toBe(true);
  });

  it("does not count a file without the execute bit", () => {
    const file = join(dir, "fake-age");
    writeFileSync(file, "");
    chmodSync(file, 0o644);
    expect(binaryOnPath("fake-age")).toBe(false);
  });

  it("does not find a name that no PATH directory holds", () => {
    expect(binaryOnPath("no-such-binary")).toBe(false);
    expect(process.env.PATH?.split(delimiter)).toEqual([dir]);
  });
});
