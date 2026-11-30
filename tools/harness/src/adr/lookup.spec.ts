import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROOT, adrFile, fakeFileSystem } from "./adr-support.js";
import { parseClassification, type Classified } from "./classification.js";
import { AdrError } from "./layout.js";
import {
  AdrDuplicateError,
  AdrHomeError,
  AdrNotFoundError,
  adrFiles,
  adrPathByNumber,
} from "./lookup.js";

vi.mock("./classification.js", async (original) => ({
  ...(await original<typeof import("./classification.js")>()),
  parseClassification: vi.fn<(text: string) => Classified[]>(),
}));

const CLASSIFICATION = "docs/decisions/classification.yaml";
const ROOT_ADR = "docs/decisions/0001-first.md";
const PLATFORM_ADR = "docs/decisions/0193-each-domain-keeps.md";
const DOMAIN_ADR = "docs/domains/identity/decisions/0150-sessions-expire.md";
const OTHER_DOMAIN_ADR = "docs/domains/telemetry/decisions/0001-other.md";

/** The classification list as parseClassification reads it: 0001 and 0193 stay at the root, 0150 belongs to identity. */
const LIST: Classified[] = [
  { number: "0001", home: "platform", why: "Stays at the root." },
  { number: "0150", home: "identity", why: "Sessions belong to identity." },
  { number: "0193", home: "platform", why: "Stays at the root." },
];

/** A repository with ADRs at the root and in two domains, one domain with no decisions folder. */
const TREE = {
  "docs/decisions/README.md": "# Decisions\n",
  [CLASSIFICATION]: "{}",
  [ROOT_ADR]: adrFile("0001", "first"),
  [PLATFORM_ADR]: adrFile("0193", "each-domain-keeps"),
  "docs/domains/context-map.md": "# Context map\n",
  "docs/domains/identity/CHARTER.md": "# Identity\n",
  [DOMAIN_ADR]: adrFile("0150", "sessions-expire"),
  "docs/domains/telemetry/CHARTER.md": "# Telemetry\n",
  [OTHER_DOMAIN_ADR]: adrFile("0001", "other"),
};

beforeEach(() => {
  vi.mocked(parseClassification).mockReturnValue(LIST);
});

describe("adrPathByNumber: resolves a number at its classified home", () => {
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
    const fs = fakeFileSystem({
      [CLASSIFICATION]: "{}",
      [ROOT_ADR]: adrFile("0001", "first"),
    });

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

describe("adrPathByNumber: refuses a number that names more than one file", () => {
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
});

describe("adrPathByNumber: refuses an ADR that is not at its classified home", () => {
  it("rejects an ADR in a domain folder other than its classified home with AdrHomeError that names the file, its home folder and the fix", async () => {
    const misplaced =
      "docs/domains/telemetry/decisions/0150-sessions-expire.md";
    const fs = fakeFileSystem({
      [CLASSIFICATION]: "{}",
      [misplaced]: adrFile("0150", "sessions-expire"),
    });

    await expect(adrPathByNumber(fs, ROOT, 150)).rejects.toThrow(AdrHomeError);
    await expect(adrPathByNumber(fs, ROOT, 150)).rejects.toThrow(
      `ADR 0150 is in ${misplaced}, but ${CLASSIFICATION} gives it home identity, whose folder is docs/domains/identity/decisions; move it into that folder with git mv, then retry.`,
    );
  });

  it("rejects a domain's ADR left in docs/decisions with AdrHomeError that names rerunning harness adr move for its home", async () => {
    const fs = fakeFileSystem({
      [CLASSIFICATION]: "{}",
      "docs/decisions/0150-sessions-expire.md": adrFile(
        "0150",
        "sessions-expire",
      ),
    });

    await expect(adrPathByNumber(fs, ROOT, 150)).rejects.toThrow(
      `ADR 0150 is in docs/decisions/0150-sessions-expire.md, but ${CLASSIFICATION} gives it home identity, whose folder is docs/domains/identity/decisions; rerun harness adr move identity, which moves it there, then retry.`,
    );
  });

  it("rejects a platform ADR found in a domain folder, naming docs/decisions as its home folder", async () => {
    const misplaced =
      "docs/domains/identity/decisions/0193-each-domain-keeps.md";
    const fs = fakeFileSystem({
      [CLASSIFICATION]: "{}",
      [misplaced]: adrFile("0193", "each-domain-keeps"),
    });

    await expect(adrPathByNumber(fs, ROOT, 193)).rejects.toThrow(
      `ADR 0193 is in ${misplaced}, but ${CLASSIFICATION} gives it home platform, whose folder is docs/decisions; move it into that folder with git mv, then retry.`,
    );
  });

  it("rejects an ADR number the classification list has no entry for, with AdrHomeError that names the file and the fix", async () => {
    const fs = fakeFileSystem({
      [CLASSIFICATION]: "{}",
      "docs/decisions/0002-new.md": adrFile("0002", "new"),
    });

    await expect(adrPathByNumber(fs, ROOT, 2)).rejects.toThrow(
      `ADR 0002 is in docs/decisions/0002-new.md, but ${CLASSIFICATION} has no entry for it; add its number with its home domain or platform (write-adr skill), then retry.`,
    );
  });

  it("rejects a repository with no classification list with AdrError that names the file and how to restore it", async () => {
    const fs = fakeFileSystem({ [ROOT_ADR]: adrFile("0001", "first") });

    await expect(adrPathByNumber(fs, ROOT, 1)).rejects.toThrow(AdrError);
    await expect(adrPathByNumber(fs, ROOT, 1)).rejects.toThrow(
      `${CLASSIFICATION} does not exist; every ADR number needs an entry there with its home domain or platform (write-adr skill).`,
    );
    expect(parseClassification).not.toHaveBeenCalled();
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
