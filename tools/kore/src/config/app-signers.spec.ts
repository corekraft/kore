import { beforeEach, expect, test, vi } from "vitest";
import { appSignerErrors, localAppSubjects } from "./app-signers.js";
import { platformSubjectError } from "./platform-subject.js";
import type { Repository } from "./types.js";

vi.mock("./platform-subject.js", () => ({
  platformSubjectError: vi.fn(),
}));

const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const issuer = "https://token.actions.githubusercontent.com";
const sound = { trust: { type: "keyless", issuer, subjects: [listed] } };

function repository(name: string, imageTrustValues: unknown): Repository {
  return {
    environment: { name },
    imageTrustValues,
  } as unknown as Repository;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(platformSubjectError).mockReturnValue(undefined);
});

test("a repository with no appSigners block has no signer error", () => {
  expect(appSignerErrors(repository("local", {}))).toEqual([]);
});

test("a sound block is accepted in the local environment", () => {
  expect(appSignerErrors(repository("local", { appSigners: sound }))).toEqual(
    [],
  );
});

test("refuses the block in nonprod and prod, and names the fix", () => {
  for (const name of ["nonprod", "prod"]) {
    expect(appSignerErrors(repository(name, { appSigners: sound }))).toEqual([
      `appSigners: only the local environment reads it, so it is refused in ${name}. To fix: remove appSigners from the image-policy values of ${name}; that environment trusts its own trust.appSubjects`,
    ]);
  }
});

test("refuses a local block with a key other than trust", () => {
  expect(
    appSignerErrors(
      repository("local", { appSigners: { ...sound, extra: true } }),
    ),
  ).toEqual([
    "appSigners: only the trust block is allowed; remove the other keys",
  ]);
});

test("refuses a local block with no trust object", () => {
  expect(
    appSignerErrors(repository("local", { appSigners: { trust: "x" } })),
  ).toEqual([
    "appSigners: needs a trust block with type keyless, issuer and subjects",
  ]);
});

test("refuses a trust block with a field other than type, issuer and subjects", () => {
  expect(
    appSignerErrors(
      repository("local", {
        appSigners: { trust: { ...sound.trust, appSubjects: [listed] } },
      }),
    ),
  ).toEqual([
    "appSigners.trust: only type, issuer and subjects are allowed; remove the others",
  ]);
});

test("refuses a trust block that is not keyless", () => {
  expect(
    appSignerErrors(
      repository("local", {
        appSigners: { trust: { ...sound.trust, type: "key" } },
      }),
    ),
  ).toEqual([
    "appSigners.trust: type must be keyless (the app signers are named by their workflow identity)",
  ]);
});

test("refuses a trust block whose issuer is not GitHub", () => {
  expect(
    appSignerErrors(
      repository("local", {
        appSigners: {
          trust: { ...sound.trust, issuer: "https://example.com" },
        },
      }),
    ),
  ).toEqual([`appSigners.trust: issuer must be ${issuer}`]);
});

test("refuses a trust block with no subjects", () => {
  expect(
    appSignerErrors(
      repository("local", {
        appSigners: { trust: { ...sound.trust, subjects: [] } },
      }),
    ),
  ).toEqual([
    "appSigners.trust: subjects must list the app images workflow at its exact 40 hex commit",
  ]);
});

test("reports each subject that the platform subject check refuses", () => {
  vi.mocked(platformSubjectError).mockReturnValue("not an exact 40 hex commit");
  expect(appSignerErrors(repository("local", { appSigners: sound }))).toEqual([
    "appSigners.trust: not an exact 40 hex commit",
  ]);
  expect(platformSubjectError).toHaveBeenCalledWith(listed);
});

test("reads the listed subjects of a keyless local block", () => {
  expect(localAppSubjects(repository("local", { appSigners: sound }))).toEqual([
    listed,
  ]);
});

test("reads no subject when the local block is missing", () => {
  expect(localAppSubjects(repository("local", {}))).toEqual([]);
});

test("reads no subject when the local block is not keyless", () => {
  expect(
    localAppSubjects(
      repository("local", {
        appSigners: { trust: { ...sound.trust, type: "key" } },
      }),
    ),
  ).toEqual([]);
});

test("drops blank subjects and reads no subject when subjects is not a list", () => {
  expect(
    localAppSubjects(
      repository("local", {
        appSigners: { trust: { ...sound.trust, subjects: [listed, " ", ""] } },
      }),
    ),
  ).toEqual([listed]);
  expect(
    localAppSubjects(
      repository("local", {
        appSigners: { trust: { ...sound.trust, subjects: "x" } },
      }),
    ),
  ).toEqual([]);
});
