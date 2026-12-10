import { describe, expect, it } from "vitest";
import { errno, fakeFileSystem } from "./flag-support.js";
import { readAppRelease, releasePath } from "./app-flag-release.js";
import { FlagError } from "./overlay.js";

const ROOT = "/repo";
const PATH = "infra/environments/vps/services/leads.release.json";
const COMMIT = "a".repeat(40);
const FRONTEND = `sha256:${"b".repeat(64)}`;
const BFF = `sha256:${"c".repeat(64)}`;

const releaseText = (spec: unknown): string =>
  JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "leads" },
    spec,
  });

const components = (digests: Record<string, string>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(digests).map(([name, digest]) => [
      name,
      { digest, attestation: `ghcr.io/corekraft/leads@${digest}` },
    ]),
  );

const releaseOf = (digests: Record<string, string>): string =>
  releaseText({ commit: COMMIT, components: components(digests) });

describe("readAppRelease rethrows a read it cannot explain", () => {
  it("rethrows a permission error, rather than reporting the release file as absent", async () => {
    const fs = fakeFileSystem(
      {},
      {
        readFile: () => Promise.reject(errno("EACCES", "permission denied")),
      },
    );

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      "permission denied",
    );
  });
});

describe("releasePath names the release file of an app record in an environment", () => {
  it("puts the release file beside the app's record in the environment's services directory", () => {
    expect(releasePath("vps", "leads")).toBe(PATH);
  });
});

describe("readAppRelease reads the commit and each component's digest of an app in an environment", () => {
  it("returns each component with its own digest, since frontend and bff are separate images", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: releaseOf({ frontend: FRONTEND, bff: BFF }),
    });

    expect(await readAppRelease(fs, ROOT, "vps", "leads")).toEqual({
      path: PATH,
      commit: COMMIT,
      components: { frontend: FRONTEND, bff: BFF },
    });
  });

  it("reads the digest of a single-component release", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: releaseOf({ frontend: FRONTEND }),
    });

    expect((await readAppRelease(fs, ROOT, "vps", "leads")).components).toEqual(
      { frontend: FRONTEND },
    );
  });

  it("refuses an app with no release file in the environment, and says the platform writes it on a release", async () => {
    const fs = fakeFileSystem({});

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      new FlagError(
        `${PATH} does not exist, so leads has no image digests to read. The platform writes this file on a release; activate the flag after the app's first release.`,
      ),
    );
  });

  it("reads only the release file of the environment it names, never another environment's", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/infra/environments/local/services/leads.release.json`]:
        releaseOf({ frontend: FRONTEND }),
    });

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      new FlagError(
        `${PATH} does not exist, so leads has no image digests to read. The platform writes this file on a release; activate the flag after the app's first release.`,
      ),
    );
  });
});

describe("readAppRelease refuses a release file it cannot read", () => {
  it("refuses a release file that is not JSON, and never reads it as a digest", async () => {
    const fs = fakeFileSystem({ [`${ROOT}/${PATH}`]: "{ commit: " });

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} is not JSON, so its image digests cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  });

  it.each([
    [
      "a spec that is not an object",
      JSON.stringify({ spec: "leads" }),
      "has no spec object",
    ],
    [
      "a commit that is not 40 lowercase hex characters",
      releaseText({
        commit: "ABC",
        components: components({ frontend: FRONTEND }),
      }),
      "has a spec.commit that is not a 40-character lowercase hex commit",
    ],
    [
      "no component at all",
      releaseText({ commit: COMMIT, components: {} }),
      "has no spec.components with at least one component",
    ],
    [
      "a component whose digest is not sha256 with 64 lowercase hex characters",
      releaseText({
        commit: COMMIT,
        components: { frontend: { digest: "sha256:abc", attestation: "x" } },
      }),
      "has a component frontend whose digest is not sha256 with 64 lowercase hex characters",
    ],
  ])(
    "refuses a release with %s, and says to restore the file from git",
    async (_case, text, fragment) => {
      const fs = fakeFileSystem({ [`${ROOT}/${PATH}`]: text });

      await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
        `${PATH} ${fragment}, so its image digests cannot be read. The platform writes this file; restore it from git, then rerun.`,
      );
    },
  );
});
