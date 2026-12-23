import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { stagedReleaseCheck } from "./staged-release.js";

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";
const OTHER_RELEASE =
  "infra/environments/nonprod/services/kore-agent-runner.release.json";

const file = (path: string, previousPath = path) =>
  ({ path, previousPath }) as ChangedFile;

const BODY = [
  "Bump undercurrent to the release that fixes the flag reader.",
  "",
  "Prod render: byte-identical",
  `Revert: ${RELEASE}`,
].join("\n");

describe("the staged-release check accepts a bump of one nonprod release file", () => {
  it("accepts one nonprod release file with a byte-identical prod render and a revert", () => {
    expect(stagedReleaseCheck([file(RELEASE)], BODY)).toStrictEqual({
      ok: true,
    });
  });
});

describe("the staged-release check refuses a diff that holds any other file", () => {
  it("refuses a diff that also changes a file beside the release file, naming that file", () => {
    const result = stagedReleaseCheck(
      [file(RELEASE), file("apps/undercurrent/src/Main.kt")],
      BODY,
    );
    expect(result).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("apps/undercurrent/src/Main.kt"),
    });
  });

  it("refuses a diff that changes a release file outside infra/environments/nonprod/services", () => {
    const prod = "infra/environments/prod/services/undercurrent.release.json";
    expect(
      stagedReleaseCheck([file(prod)], BODY.replace(RELEASE, prod)),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining(prod),
    });
  });

  it("refuses a diff that changes a second release file", () => {
    expect(
      stagedReleaseCheck([file(RELEASE), file(OTHER_RELEASE)], BODY),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("2 release files"),
    });
  });

  it("refuses a rename that moves a file into the release path from outside it", () => {
    expect(
      stagedReleaseCheck([file(RELEASE, "apps/old.json")], BODY),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("apps/old.json"),
    });
  });

  it("refuses a diff that changes no file, and names the release path it needs", () => {
    expect(stagedReleaseCheck([], BODY)).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("infra/environments/nonprod/services"),
    });
  });
});

describe("the staged-release check refuses a body with no byte-identical prod render", () => {
  it("refuses a body with no prod render line, and names the line to add", () => {
    expect(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace("Prod render: byte-identical", ""),
      ),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("Prod render: byte-identical"),
    });
  });

  it("refuses a body whose prod render differs", () => {
    expect(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace("Prod render: byte-identical", "Prod render: differs"),
      ),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("Prod render: byte-identical"),
    });
  });

  it("ignores a prod render line hidden in an HTML comment", () => {
    expect(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(
          "Prod render: byte-identical",
          "<!-- Prod render: byte-identical -->",
        ),
      ),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining("Prod render: byte-identical"),
    });
  });
});

describe("the staged-release check refuses a body that names no revert", () => {
  it("refuses a body whose revert names another file, and names the release file to revert", () => {
    expect(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(`Revert: ${RELEASE}`, `Revert: ${OTHER_RELEASE}`),
      ),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining(`Revert: ${RELEASE}`),
    });
  });

  it("refuses a body with no revert line", () => {
    expect(
      stagedReleaseCheck(
        [file(RELEASE)],
        BODY.replace(`Revert: ${RELEASE}`, ""),
      ),
    ).toStrictEqual({
      ok: false,
      reason: expect.stringContaining(`Revert: ${RELEASE}`),
    });
  });
});
