import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { stagedReleaseCheck } from "./staged-release.js";

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";
const OTHER_RELEASE =
  "infra/environments/nonprod/services/kore-agent-runner.release.json";
const PROD = "infra/environments/prod/services/undercurrent.release.json";

const file = (path: string, previousPath = path, status = "modified") =>
  ({ path, previousPath, status, deleted: false }) as ChangedFile;

const BODY = [
  "Bump undercurrent to the release that fixes the flag reader.",
  "",
  "Prod render: byte-identical",
  `Revert: ${RELEASE}`,
].join("\n");

const refused = (result: unknown, text: string) =>
  expect(result).toStrictEqual({
    ok: false,
    reason: expect.stringContaining(text),
  });

describe("the staged-release check accepts a bump of one nonprod release file", () => {
  it("accepts one nonprod release file with a byte-identical prod render and a revert", () => {
    expect(stagedReleaseCheck([file(RELEASE)], BODY)).toStrictEqual({
      ok: true,
    });
  });
});

describe("the staged-release check refuses a diff that holds any other file", () => {
  it("refuses a diff that also changes a file beside the release file, naming that file", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE), file("apps/undercurrent/src/Main.kt")],
        BODY,
      ),
      "apps/undercurrent/src/Main.kt",
    );
  });

  it("refuses a release file outside infra/environments/nonprod/services", () => {
    refused(
      stagedReleaseCheck([file(PROD)], BODY.replace(RELEASE, PROD)),
      PROD,
    );
  });

  it("refuses a diff that changes a second release file", () => {
    refused(
      stagedReleaseCheck([file(RELEASE), file(OTHER_RELEASE)], BODY),
      "2 release files",
    );
  });

  it("refuses a rename that moves a file into the release path from outside it", () => {
    refused(
      stagedReleaseCheck([file(RELEASE, "apps/old.json")], BODY),
      "apps/old.json",
    );
  });

  it("refuses a diff that changes no file, and names the release path it needs", () => {
    refused(
      stagedReleaseCheck([], BODY),
      "infra/environments/nonprod/services",
    );
  });
});

describe("the staged-release check refuses a release file that is not a plain bump", () => {
  it("refuses adding a release file, which has no previous file to revert to", () => {
    refused(
      stagedReleaseCheck([file(RELEASE, RELEASE, "added")], BODY),
      "added",
    );
  });

  it("tells the writer to change the release file in place, or declare the pattern that fits", () => {
    expect(
      stagedReleaseCheck([file(RELEASE, RELEASE, "added")], BODY),
    ).toStrictEqual({
      ok: false,
      reason: `the release file ${RELEASE} is added, deleted, copied or renamed; staged-release needs a bump of a release file that exists at the merge base, so its previous file can be the revert. Change the existing release file in place, or declare the safety pattern that fits the diff.`,
    });
  });

  it("refuses renaming a release file inside its folder, naming the rename rather than the file count", () => {
    refused(
      stagedReleaseCheck([file(RELEASE, OTHER_RELEASE, "renamed")], BODY),
      "renamed",
    );
  });

  it("refuses deleting a release file, which leaves no release to bump", () => {
    refused(
      stagedReleaseCheck(
        [{ ...file(RELEASE), deleted: true } as ChangedFile],
        BODY,
      ),
      "deleted",
    );
  });
});

describe("the staged-release check refuses a body with no byte-identical prod render", () => {
  it("refuses a body with no prod render line, and names the line to add", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace("Prod render: byte-identical", ""),
      ),
      "Prod render: byte-identical",
    );
  });

  it("refuses a body whose prod render differs", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace("Prod render: byte-identical", "Prod render: differs"),
      ),
      "Prod render: byte-identical",
    );
  });

  it("ignores a prod render line hidden in an HTML comment", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(
          "Prod render: byte-identical",
          "<!-- Prod render: byte-identical -->",
        ),
      ),
      "Prod render: byte-identical",
    );
  });
});

describe("the staged-release check refuses a body that names no revert", () => {
  it("refuses a body whose revert names another file, and names the release file to revert", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(`Revert: ${RELEASE}`, `Revert: ${OTHER_RELEASE}`),
      ),
      `Revert: ${RELEASE}`,
    );
  });

  it("refuses a body with no revert line", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(`Revert: ${RELEASE}`, ""),
      ),
      `Revert: ${RELEASE}`,
    );
  });
});

describe("the staged-release check names the line to replace or keep", () => {
  it("says to replace a prod render line that differs, and names the line it found", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace("Prod render: byte-identical", "Prod render: differs"),
      ),
      'the body\'s prod render line says "differs". Replace that line with `Prod render: byte-identical`',
    );
  });

  it("says to keep one prod render line when the body repeats it, and names the values it found", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        `${BODY}\nProd render: byte-identical`,
      ),
      'the body has 2 prod render lines. Keep exactly one `Prod render: byte-identical` line, and replace the others. The values found are "byte-identical" and "byte-identical".',
    );
  });

  it("says to replace a revert line that names another file, and names the release file", () => {
    refused(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(`Revert: ${RELEASE}`, `Revert: ${OTHER_RELEASE}`),
      ),
      `Replace that line with \`Revert: ${RELEASE}\``,
    );
  });

  it("says to keep one revert line when the body repeats it", () => {
    refused(
      stagedReleaseCheck([file(RELEASE)], `${BODY}\nRevert: ${OTHER_RELEASE}`),
      `the body has 2 revert lines. Keep exactly one \`Revert: ${RELEASE}\` line, and replace the others.`,
    );
  });
});
