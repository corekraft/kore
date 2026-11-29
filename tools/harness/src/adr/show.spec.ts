import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Command } from "../runtime/index.js";
import { adrCommands } from "./commands.js";
import { ROOT, fakeDeps, fakeFileSystem } from "./adr-support.js";
import {
  AdrDuplicateError,
  AdrNotFoundError,
  adrPathByNumber,
} from "./lookup.js";

vi.mock("./lookup.js", async (original) => ({
  ...(await original<typeof import("./lookup.js")>()),
  adrPathByNumber: vi.fn(),
}));

const lookup = vi.mocked(adrPathByNumber);
const PATH = "docs/domains/identity/decisions/0150-sessions-expire.md";
const NOT_FOUND =
  "no ADR is numbered 0999 in docs/decisions or docs/domains/*/decisions; check the number against docs/index.md.";
const DUPLICATE =
  "ADR 0001 is in more than one file: docs/decisions/0001-first.md, docs/domains/telemetry/decisions/0001-other.md; renumber one so each ADR number names one file, then retry.";
const MISSING =
  "Missing ADR number; run `harness adr show <number>`, such as `harness adr show 193`.\n";

function command(name: string): Command {
  const found = adrCommands[name];
  if (found === undefined) {
    throw new Error(`no ${name} command`);
  }
  return found;
}

beforeEach(() => {
  lookup.mockReset();
});

describe("adr show through the command table", () => {
  it("prints the path of the ADR the number names, looked up in the repository root", async () => {
    lookup.mockResolvedValue(PATH);
    const fs = fakeFileSystem();
    const { deps, mocks } = fakeDeps(fs);
    expect(
      await command("show").run({
        json: false,
        operand: "150",
        options: {},
        deps,
      }),
    ).toBe(0);
    expect(lookup.mock.calls).toEqual([[fs, ROOT, "150"]]);
    expect(mocks.stdout.mock.calls).toEqual([[`${PATH}\n`]]);
    expect(mocks.stderr).not.toHaveBeenCalled();
  });

  it("prints the number in four digits and the path as JSON with --json", async () => {
    lookup.mockResolvedValue(PATH);
    const { deps, mocks } = fakeDeps();
    expect(
      await command("show").run({
        json: true,
        operand: "150",
        options: {},
        deps,
      }),
    ).toBe(0);
    expect(mocks.stdout.mock.calls).toEqual([
      [`${JSON.stringify({ number: "0150", path: PATH })}\n`],
    ]);
  });
});

describe("adr show refusals through the command table", () => {
  it("refuses an unknown number with the lookup's message and exits 1, printing nothing", async () => {
    lookup.mockRejectedValue(new AdrNotFoundError("0999"));
    const { deps, mocks } = fakeDeps();
    expect(
      await command("show").run({
        json: false,
        operand: "999",
        options: {},
        deps,
      }),
    ).toBe(1);
    expect(mocks.stderr.mock.calls).toEqual([[`${NOT_FOUND}\n`]]);
    expect(mocks.stdout).not.toHaveBeenCalled();
  });

  it("refuses a number held by two files, listing both paths, and exits 1", async () => {
    lookup.mockRejectedValue(
      new AdrDuplicateError("0001", [
        "docs/decisions/0001-first.md",
        "docs/domains/telemetry/decisions/0001-other.md",
      ]),
    );
    const { deps, mocks } = fakeDeps();
    expect(
      await command("show").run({
        json: false,
        operand: "1",
        options: {},
        deps,
      }),
    ).toBe(1);
    expect(mocks.stderr.mock.calls).toEqual([[`${DUPLICATE}\n`]]);
    expect(mocks.stdout).not.toHaveBeenCalled();
  });

  it("prints an unknown number as a JSON error on stderr with --json", async () => {
    lookup.mockRejectedValue(new AdrNotFoundError("0999"));
    const { deps, mocks } = fakeDeps();
    expect(
      await command("show").run({
        json: true,
        operand: "999",
        options: {},
        deps,
      }),
    ).toBe(1);
    expect(mocks.stderr.mock.calls).toEqual([
      [`${JSON.stringify({ error: NOT_FOUND })}\n`],
    ]);
    expect(mocks.stdout).not.toHaveBeenCalled();
  });

  it("names the missing number and exits 1 without looking anything up", async () => {
    const { deps, mocks } = fakeDeps();
    expect(await command("show").run({ json: false, options: {}, deps })).toBe(
      1,
    );
    expect(mocks.stderr.mock.calls).toEqual([[MISSING]]);
    expect(lookup).not.toHaveBeenCalled();
  });
});
