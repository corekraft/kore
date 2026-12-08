import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import { addsSource, unreadable } from "./none-files.js";
import { add, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({
  isTooling: (f: { path: string }) => f.path.startsWith("tools/"),
}));
vi.mock("./charter-paths.js", () => ({ isCharterPath: () => false }));
vi.mock("./none-files.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-files.js")>()),
  addsSource: vi.fn(),
  unreadable: vi.fn(),
}));

const none = (files: ChangedFile[]) => hintsFor("none", files, [], []);

beforeEach(() => {
  vi.mocked(addsSource).mockReturnValue(false);
  vi.mocked(unreadable).mockReturnValue(false);
});

describe("hintsFor none names the files that the unreadable check picks", () => {
  it("names each changed file the unreadable check picks, and no other", () => {
    vi.mocked(unreadable).mockImplementation(
      (f) => f.path === "tools/kore/scripts/ship.sh",
    );
    expect(
      none([
        file("tools/kore/scripts/ship.sh", [[add("echo changed")]]),
        file("tools/kore/src/a.ts", [[add("const x = 1;")]]),
      ]).uncheckedFiles,
    ).toEqual(["tools/kore/scripts/ship.sh"]);
  });

  it("names a renamed file the unreadable check picks by its old and new path", () => {
    vi.mocked(unreadable).mockReturnValue(true);
    expect(
      none([file("tools/kore/scripts/b.sh", [], "tools/kore/scripts/a.sh")])
        .uncheckedFiles,
    ).toEqual(["tools/kore/scripts/a.sh -> tools/kore/scripts/b.sh"]);
  });

  it("names nothing when the unreadable check passes every changed file", () => {
    expect(
      none([file("tools/kore/src/a.ts", [[add("const x = 1;")]])])
        .uncheckedFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none names the files that the added-source check picks", () => {
  it("names each added file the check picks, and no other", () => {
    vi.mocked(addsSource).mockImplementation(
      (f) => f.path === "tools/kore/src/route.spec.handler.ts",
    );
    expect(
      none([
        { ...file("tools/kore/src/route.spec.handler.ts"), status: "added" },
        { ...file("tools/kore/src/other.ts"), status: "modified" },
      ]).addedSourceFiles,
    ).toEqual(["tools/kore/src/route.spec.handler.ts"]);
  });

  it("names nothing when the added-source check passes every changed file", () => {
    expect(
      none([{ ...file("docs/guides/a.md"), status: "added" }]).addedSourceFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none: tooling that acts outside the repository, in JavaScript or TypeScript", () => {
  it("names a tooling file that reads the home directory through process.env.HOME", () => {
    expect(
      none([
        file("tools/kore/src/paths.ts", [
          [add("const home = process.env.HOME;")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/paths.ts"]);
  });

  it('names a tooling file that reads the home directory through process.env["HOME"]', () => {
    expect(
      none([
        file("tools/kore/src/paths.ts", [
          [add('const home = process.env["HOME"];')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/paths.ts"]);
  });

  it("names a tooling file that names a path under the home directory with ~/", () => {
    expect(
      none([
        file("tools/kore/src/cache.ts", [
          [add('const dir = "~/.config/kore";')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/cache.ts"]);
  });

  it("names a tooling file that calls a bare exec", () => {
    expect(
      none([
        file("tools/kore/src/run.ts", [[add('exec("git push origin main");')]]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/run.ts"]);
  });

  it("leaves out a regular expression exec, which runs no process", () => {
    expect(
      none([
        file("tools/kore/src/parse.ts", [
          [add("const found = FIX_TYPE.exec(title);")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });
});
