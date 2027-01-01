import { describe, expect, it } from "vitest";
import { release } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

describe("permissionProblems: coarse permissions text in release.yaml", () => {
  const coarse = (job: string, text: string) =>
    `release.yaml: job ${job} requests ${text}; name each scope, so that the guard can read which ones write`;
  const onRelease = (text: string) =>
    release().replace(
      "    permissions:\n      contents: read\n      packages: write\n      id-token: write\n",
      `    permissions: ${text}\n`,
    );

  it.each(["write-all", "${{ inputs.permissions }}"])(
    "refuses %s on the signing job release",
    (text) => {
      expect(permissionProblems({ "release.yaml": onRelease(text) })).toEqual([
        coarse("release", text),
      ]);
    },
  );

  it.each(["write-all", "${{ inputs.permissions }}"])(
    "refuses %s on another job",
    (text) => {
      expect(
        permissionProblems({
          "release.yaml": release({ extra: `permissions: ${text}` }),
        }),
      ).toEqual([coarse("extra", text)]);
    },
  );

  it.each(["read-all"])("keeps %s on the signing job", (text) => {
    expect(permissionProblems({ "release.yaml": onRelease(text) })).toEqual([]);
  });

  it.each(["read-all"])("keeps %s on another job", (text) => {
    expect(
      permissionProblems({
        "release.yaml": release({ extra: `permissions: ${text}` }),
      }),
    ).toEqual([]);
  });
});
