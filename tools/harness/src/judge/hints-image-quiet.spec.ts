import { describe, expect, it, vi } from "vitest";
import { hintsFor } from "./hints.js";
import { file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const INFRA = "infra/environments/local/environment.yaml";

describe("hintsFor no-behaviour-change: an image's manifest, lockfile and tests", () => {
  it.each([
    "images/web/package.json",
    "images/web/package-lock.json",
    "images/web/src/index.test.js",
  ])("%s alone is not a behavioural path (ADR 0203)", (path) => {
    expect(hintsFor("no-behaviour-change", [file(path)])).toEqual({
      behaviouralPaths: [],
      toolingPaths: [],
      noBehaviouralDiff: true,
    });
  });

  it("a manifest beside the image's Dockerfile stays behavioural, and names the Dockerfile", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file("images/web/package.json"),
        file("images/web/Dockerfile"),
      ]),
    ).toMatchObject({
      behaviouralPaths: ["images/web/Dockerfile"],
      noBehaviouralDiff: false,
    });
  });

  it.each([
    "images/web/Dockerfile",
    "images/web/src/index.js",
    "images/web/entrypoint.sh",
  ])("%s is behavioural, whatever it sits beside", (path) => {
    expect(hintsFor("no-behaviour-change", [file(path)])).toMatchObject({
      behaviouralPaths: [path],
      noBehaviouralDiff: false,
    });
  });

  it("a manifest and lockfile beside an infra file stay behavioural, the diff being cluster-facing", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file("images/web/package.json"),
        file("images/web/package-lock.json"),
        file(INFRA),
      ]),
    ).toMatchObject({
      behaviouralPaths: [
        "images/web/package.json",
        "images/web/package-lock.json",
        INFRA,
      ],
      noBehaviouralDiff: false,
    });
  });

  it("a manifest beside an apps file stays behavioural, the diff being cluster-facing", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file("images/web/package.json"),
        file("apps/web/values.yaml"),
      ]),
    ).toMatchObject({
      behaviouralPaths: ["images/web/package.json", "apps/web/values.yaml"],
      noBehaviouralDiff: false,
    });
  });

  it("an image named like a chart is cluster-facing, so its manifest stays behavioural", () => {
    expect(
      hintsFor("no-behaviour-change", [file("images/chart/package.json")]),
    ).toMatchObject({
      behaviouralPaths: ["images/chart/package.json"],
      noBehaviouralDiff: false,
    });
  });
});

describe("hintsFor no-behaviour-change: renames and paths that do not place", () => {
  it("a manifest renamed from a product path stays behavioural, since the old path is not quiet", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file("images/web/package.json", [], "apps/web/package.json"),
      ]),
    ).toMatchObject({
      behaviouralPaths: ["apps/web/package.json -> images/web/package.json"],
      noBehaviouralDiff: false,
    });
  });

  it("a test renamed to a source file stays behavioural, since the new path is not quiet", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file("images/web/src/index.js", [], "images/web/src/index.test.js"),
      ]),
    ).toMatchObject({ noBehaviouralDiff: false });
  });

  it("a lockfile renamed to the manifest stays quiet when both paths are quiet", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file("images/web/package.json", [], "images/web/package-lock.json"),
      ]),
    ).toMatchObject({ behaviouralPaths: [], noBehaviouralDiff: true });
  });

  it.each([
    "images/web/nested/package.json",
    "images/web/package.json.bak",
    "images/web/src/a.test.js.bak",
    "images/.hidden/package.json",
    "images/../package.json",
    "images/package.json",
  ])("%s is not a placed image path and stays behavioural", (path) => {
    expect(hintsFor("no-behaviour-change", [file(path)])).toMatchObject({
      behaviouralPaths: [path],
      noBehaviouralDiff: false,
    });
  });
});
