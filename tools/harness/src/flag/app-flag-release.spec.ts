import { describe, expect, it } from "vitest";
import { fakeFileSystem } from "./flag-support.js";
import { readAppRelease, releasePath } from "./app-flag-release.js";
import { FlagError } from "./overlay.js";

const ROOT = "/repo";
const PATH = "infra/environments/vps/services/leads.release.json";
const COMMIT = "a".repeat(40);
const DIGEST = `sha256:${"b".repeat(64)}`;
const OTHER = `sha256:${"c".repeat(64)}`;

const release = (components: Record<string, { digest: string }>): string =>
  JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "leads" },
    spec: {
      commit: COMMIT,
      components: Object.fromEntries(
        Object.entries(components).map(([name, { digest }]) => [
          name,
          { digest, attestation: `ghcr.io/corekraft/leads@${digest}` },
        ]),
      ),
    },
  });

describe("releasePath names the release file of an app record in an environment", () => {
  it("puts the release file beside the app's record in the environment's services directory", () => {
    expect(releasePath("vps", "leads")).toBe(PATH);
  });
});

describe("readAppRelease reads the current commit and digest of an app in an environment", () => {
  it("returns the commit and the digest that every component shares", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: release({
        frontend: { digest: DIGEST },
        bff: { digest: DIGEST },
      }),
    });

    expect(await readAppRelease(fs, ROOT, "vps", "leads")).toEqual({
      path: PATH,
      commit: COMMIT,
      digest: DIGEST,
    });
  });

  it("reads the digest of a single-component release", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: release({ frontend: { digest: DIGEST } }),
    });

    expect((await readAppRelease(fs, ROOT, "vps", "leads")).digest).toBe(
      DIGEST,
    );
  });

  it("refuses a release whose frontend and bff hold different digests, so the app has no single current digest", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: release({
        frontend: { digest: DIGEST },
        bff: { digest: OTHER },
      }),
    });

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      new FlagError(
        `${PATH} holds two digests, one for frontend and one for bff, so leads has no single current digest and no app flag turns on until they match. Wait for the next release that rebuilds both, then rerun.`,
      ),
    );
  });

  it("refuses an app with no release file in the environment, and says the platform writes it on a release", async () => {
    const fs = fakeFileSystem({});

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      new FlagError(
        `${PATH} does not exist, so leads has no current digest to match. The platform writes this file on a release; activate the flag after the app's first release.`,
      ),
    );
  });

  it("reads only the release file of the environment it names, never another environment's", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/infra/environments/local/services/leads.release.json`]: release(
        { frontend: { digest: OTHER } },
      ),
    });

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      new FlagError(
        `${PATH} does not exist, so leads has no current digest to match. The platform writes this file on a release; activate the flag after the app's first release.`,
      ),
    );
  });

  it("refuses a release file that is not JSON, and never reads it as a digest", async () => {
    const fs = fakeFileSystem({ [`${ROOT}/${PATH}`]: "{ commit: " });

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} is not JSON, so the app's current digest cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  });

  it("refuses a release with no component, since it names no digest to match", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: release({}),
    });

    await expect(readAppRelease(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} holds no component, so leads has no current digest to match. The platform writes this file on a release; restore it from git, then rerun.`,
    );
  });
});
