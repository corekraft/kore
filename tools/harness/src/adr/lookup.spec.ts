import { describe, expect, it } from "vitest";
import { ROOT, adrFile, fakeFileSystem } from "./adr-support.js";
import {
  AdrDuplicateError,
  AdrNotFoundError,
  adrFiles,
  adrPathByNumber,
} from "./lookup.js";

const ROOT_ADR = "docs/decisions/0001-first.md";
const PLATFORM_ADR = "docs/decisions/0193-each-domain-keeps.md";
const DOMAIN_ADR = "docs/domains/identity/decisions/0150-sessions-expire.md";
const OTHER_DOMAIN_ADR = "docs/domains/telemetry/decisions/0001-other.md";

/** A repository with ADRs at the root and in two domains, one domain with no decisions folder. */
const TREE = {
  "docs/decisions/README.md": "# Decisions\n",
  [ROOT_ADR]: adrFile("0001", "first"),
  [PLATFORM_ADR]: adrFile("0193", "each-domain-keeps"),
  "docs/domains/context-map.md": "# Context map\n",
  "docs/domains/identity/CHARTER.md": "# Identity\n",
  [DOMAIN_ADR]: adrFile("0150", "sessions-expire"),
  "docs/domains/telemetry/CHARTER.md": "# Telemetry\n",
  [OTHER_DOMAIN_ADR]: adrFile("0001", "other"),
};

describe("adrPathByNumber", () => {
  it("returns the path of an ADR in the root decisions folder", async () => {
    const fs = fakeFileSystem(TREE);

    expect(await adrPathByNumber(fs, ROOT, 193)).toBe(PLATFORM_ADR);
  });

  it("returns the path of an ADR in a domain's decisions folder", async () => {
    const fs = fakeFileSystem(TREE);

    expect(await adrPathByNumber(fs, ROOT, 150)).toBe(DOMAIN_ADR);
  });

  it("reads the number whether it is written as an integer or in four digits", async () => {
    const fs = fakeFileSystem(TREE);

    expect(await adrPathByNumber(fs, ROOT, "0193")).toBe(PLATFORM_ADR);
    expect(await adrPathByNumber(fs, ROOT, "193")).toBe(PLATFORM_ADR);
  });

  it("finds the root ADR when the repository has no domains folder", async () => {
    const fs = fakeFileSystem({ [ROOT_ADR]: adrFile("0001", "first") });

    expect(await adrPathByNumber(fs, ROOT, 1)).toBe(ROOT_ADR);
  });

  it("rejects an unknown number with AdrNotFoundError that names it", async () => {
    const fs = fakeFileSystem(TREE);

    await expect(adrPathByNumber(fs, ROOT, 999)).rejects.toThrow(
      AdrNotFoundError,
    );
    await expect(adrPathByNumber(fs, ROOT, 999)).rejects.toThrow(
      "no ADR is numbered 0999 in docs/decisions or docs/domains/*/decisions; check the number against docs/index.md.",
    );
  });

  it("rejects a number in both the root and a domain folder with AdrDuplicateError that lists both paths", async () => {
    const fs = fakeFileSystem(TREE);

    await expect(adrPathByNumber(fs, ROOT, 1)).rejects.toThrow(
      AdrDuplicateError,
    );
    await expect(adrPathByNumber(fs, ROOT, 1)).rejects.toThrow(
      `ADR 0001 is in more than one file: ${ROOT_ADR}, ${OTHER_DOMAIN_ADR}; renumber one so each ADR number names one file, then retry.`,
    );
  });

  it("rejects a number found twice in one folder with AdrDuplicateError that lists both paths", async () => {
    const twin = "docs/domains/identity/decisions/0150-sessions-live.md";
    const fs = fakeFileSystem({
      ...TREE,
      [twin]: adrFile("0150", "sessions-live"),
    });

    await expect(adrPathByNumber(fs, ROOT, 150)).rejects.toThrow(
      `ADR 0150 is in more than one file: ${DOMAIN_ADR}, ${twin}; renumber one so each ADR number names one file, then retry.`,
    );
  });

  it("rejects text that is not an ADR number before it reads the tree", async () => {
    const fs = fakeFileSystem(TREE);

    await expect(adrPathByNumber(fs, ROOT, "abc")).rejects.toThrow(
      '"abc" is not an ADR number; give its digits, such as 193 or 0193.',
    );
    expect(fs.readdir).not.toHaveBeenCalled();
  });

  it("never writes to the tree", async () => {
    const fs = fakeFileSystem(TREE);

    await adrPathByNumber(fs, ROOT, 193);
    await adrPathByNumber(fs, ROOT, 150);

    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("adrFiles", () => {
  it("lists every numbered ADR in the root folder, then each domain's, each with its four-digit number", async () => {
    const fs = fakeFileSystem(TREE);

    expect(await adrFiles(fs, ROOT)).toEqual([
      { path: ROOT_ADR, number: "0001" },
      { path: PLATFORM_ADR, number: "0193" },
      { path: DOMAIN_ADR, number: "0150" },
      { path: OTHER_DOMAIN_ADR, number: "0001" },
    ]);
  });

  it("skips a file that is not a numbered ADR, such as a README in the decisions folder", async () => {
    const fs = fakeFileSystem(TREE);

    const listed = (await adrFiles(fs, ROOT)).map((file) => file.path);
    expect(listed).not.toContain("docs/decisions/README.md");
  });

  it("lists the root ADRs alone when the repository has no domains folder", async () => {
    const fs = fakeFileSystem({ [ROOT_ADR]: adrFile("0001", "first") });

    expect(await adrFiles(fs, ROOT)).toEqual([
      { path: ROOT_ADR, number: "0001" },
    ]);
  });

  it("writes nothing and reads no domain folder that does not exist", async () => {
    const fs = fakeFileSystem({ [ROOT_ADR]: adrFile("0001", "first") });

    await adrFiles(fs, ROOT);

    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(fs.readdir).not.toHaveBeenCalledWith(`${ROOT}/docs/domains`);
  });
});
