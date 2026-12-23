import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { stagedReleaseCheck } from "./staged-release.js";

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";
const OTHER_RELEASE =
  "infra/environments/nonprod/services/kore-agent-runner.release.json";
const PROD = "infra/environments/prod/services/undercurrent.release.json";
const RENDER = "Prod render: byte-identical";
const BODY = [
  "Bump undercurrent to the release that fixes the flag reader.",
  "",
  RENDER,
  `Revert: ${RELEASE}`,
].join("\n");

const file = (path: string, previousPath = path, status = "modified") =>
  ({ path, previousPath, status, deleted: false }) as ChangedFile;

const refuses = (files: ChangedFile[], text: string, body = BODY) =>
  expect(stagedReleaseCheck(files, body)).toStrictEqual({
    ok: false,
    reason: expect.stringContaining(text),
  });

describe("the staged-release check", () => {
  it("accepts one nonprod release file with a byte-identical prod render and a revert", () => {
    expect(stagedReleaseCheck([file(RELEASE)], BODY)).toStrictEqual({
      ok: true,
    });
  });

  it("refuses a diff that also changes a file beside the release file, naming that file", () => {
    refuses(
      [file(RELEASE), file("apps/undercurrent/src/Main.kt")],
      "apps/undercurrent/src/Main.kt",
    );
  });

  it("refuses a release file outside infra/environments/nonprod/services", () => {
    refuses([file(PROD)], PROD, BODY.replace(RELEASE, PROD));
  });

  it("refuses a diff that changes a second release file", () => {
    refuses([file(RELEASE), file(OTHER_RELEASE)], "2 release files");
  });

  it("refuses a rename that moves a file into the release path from outside it", () => {
    refuses([file(RELEASE, "apps/old.json")], "apps/old.json");
  });

  it("refuses a diff that changes no file, and names the release path it needs", () => {
    refuses([], "infra/environments/nonprod/services");
  });

  it("refuses adding a release file, which has no previous file to revert to", () => {
    refuses([file(RELEASE, RELEASE, "added")], "added");
  });

  it("refuses renaming a release file inside its folder, naming the rename", () => {
    refuses([file(RELEASE, OTHER_RELEASE, "renamed")], "renamed");
  });

  it("refuses deleting a release file, which leaves no release to bump", () => {
    refuses([{ ...file(RELEASE), deleted: true } as ChangedFile], "deleted");
  });

  it("refuses a body with no prod render line, and names the line to add", () => {
    refuses([file(RELEASE)], RENDER, BODY.replace(RENDER, ""));
  });

  it("refuses a body whose prod render differs", () => {
    refuses(
      [file(RELEASE)],
      RENDER,
      BODY.replace(RENDER, "Prod render: differs"),
    );
  });

  it("ignores a prod render line hidden in an HTML comment", () => {
    refuses(
      [file(RELEASE)],
      RENDER,
      BODY.replace(RENDER, `<!-- ${RENDER} -->`),
    );
  });

  it("refuses a body whose revert names another file, and names the release file to revert", () => {
    refuses(
      [file(RELEASE)],
      `Revert: ${RELEASE}`,
      BODY.replace(`Revert: ${RELEASE}`, `Revert: ${OTHER_RELEASE}`),
    );
  });

  it("refuses a body with no revert line", () => {
    refuses(
      [file(RELEASE)],
      `Revert: ${RELEASE}`,
      BODY.replace(`Revert: ${RELEASE}`, ""),
    );
  });
});

describe("the staged-release check names the line to replace or keep", () => {
  it("says to replace a prod render line that differs, and names the line it found", () => {
    refuses(
      [file(RELEASE)],
      'the body\'s prod render line says "differs". Replace that line with `Prod render: byte-identical`',
      BODY.replace(RENDER, "Prod render: differs"),
    );
  });

  it("says to keep one prod render line when the body repeats it, and names the lines it found", () => {
    refuses(
      [file(RELEASE)],
      'the body has 2 prod render lines. Keep exactly one `Prod render: byte-identical` line, and replace the others. The values found are "byte-identical" and "byte-identical".',
      `${BODY}\n${RENDER}`,
    );
  });

  it("says to replace a revert line that names another file, and names the release file", () => {
    refuses(
      [file(RELEASE)],
      `Replace that line with \`Revert: ${RELEASE}\``,
      BODY.replace(`Revert: ${RELEASE}`, `Revert: ${OTHER_RELEASE}`),
    );
  });

  it("says to keep one revert line when the body repeats it", () => {
    refuses(
      [file(RELEASE)],
      `the body has 2 revert lines. Keep exactly one \`Revert: ${RELEASE}\` line, and replace the others.`,
      `${BODY}\nRevert: ${OTHER_RELEASE}`,
    );
  });
});
