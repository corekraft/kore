import { describe, expect, it } from "vitest";
import { checkedFiles } from "./pr-from-result-files.js";

const secretShaped = (): string => ["ghp", "_", "a".repeat(36)].join("");

const check = async (section: string, paths: string[]) =>
  checkedFiles(`Text.\n\n## Files\n\n${section}\n`, paths);

describe("the changed files of a result, against the section Files of its ticket", () => {
  it("passes each changed file that the section Files names", async () => {
    await expect(
      check("- `docs/a.md`\n- `apps/web/src/`", [
        "docs/a.md",
        "apps/web/src/Main.kt",
      ]),
    ).resolves.toBeUndefined();
  });

  it("refuses a changed file that the section Files does not name, in one sentence, and names the file", async () => {
    await expect(check("- `docs/a.md`", ["docs/b.md"])).rejects.toThrow(
      "The changed file docs/b.md is not named by the section Files of the ticket, so nothing was unpacked; name it in the section Files or remove it from the result, then rerun.",
    );
  });

  it("refuses a changed file that a fixed rule refuses, though the section Files names its folder", async () => {
    await expect(
      check("- `apps/web/src/`", ["apps/web/src/auth/Main.kt"]),
    ).rejects.toThrow(
      "The changed file apps/web/src/auth/Main.kt is refused by a fixed rule, so nothing was unpacked; remove it from the result, then rerun.",
    );
  });

  it("names a refused file by its number when its name holds a secret form", async () => {
    const path = `apps/web/src/${secretShaped()}.kt`;

    await expect(check("- `docs/a.md`", [path])).rejects.toThrow(
      "The changed file number 1 of the result is not named by the section Files of the ticket, so nothing was unpacked; name it in the section Files or remove it from the result, then rerun.",
    );
  });

  it("names a refused file by its number when its name holds a character outside printable ASCII", async () => {
    await expect(
      check("- `docs/a.md`", ["docs/Main\u00e9.md"]),
    ).rejects.toThrow(
      "The changed file number 1 of the result is not named by the section Files of the ticket, so nothing was unpacked; name it in the section Files or remove it from the result, then rerun.",
    );
  });

  it("names the first refused file and not a later refused file", async () => {
    await expect(
      check("- `docs/a.md`", ["docs/y.md", "docs/z.md"]),
    ).rejects.toThrow(
      "The changed file docs/y.md is not named by the section Files of the ticket, so nothing was unpacked; name it in the section Files or remove it from the result, then rerun.",
    );
    await expect(
      check("- `docs/a.md`", ["docs/y.md", "docs/z.md"]),
    ).rejects.not.toThrow("docs/z.md");
  });

  it("refuses a section Files entry that a fixed rule refuses, before any changed file is checked", async () => {
    await expect(
      check("- `apps/web/src/auth.ts`", ["docs/a.md"]),
    ).rejects.toThrow(/apps\/web\/src\/auth\.ts/u);
  });
});
