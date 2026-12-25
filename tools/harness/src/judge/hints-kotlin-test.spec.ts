import { describe, expect, it } from "vitest";
import { hintsFor } from "./hints.js";
import { file } from "./tooling.fixtures.js";

const WEB_SOURCE = "apps/web/src/main/kotlin/Web.kt";
const WEB_TESTS = Array.from(
  { length: 10 },
  (_, index) => `apps/web/src/test/kotlin/WebTest${index}.kt`,
);

describe("hintsFor no-behaviour-change over Kotlin files", () => {
  it("keeps the one Kotlin file under src/main behavioural, beside ten under src/test", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file(WEB_SOURCE),
        ...WEB_TESTS.map((path) => file(path)),
      ]),
    ).toEqual({
      behaviouralPaths: [WEB_SOURCE],
      toolingPaths: [],
      noBehaviouralDiff: false,
    });
  });

  it("finds no behavioural diff in Kotlin tests under src/test alone", () => {
    expect(
      hintsFor(
        "no-behaviour-change",
        WEB_TESTS.map((path) => file(path)),
      ),
    ).toEqual({
      behaviouralPaths: [],
      toolingPaths: [],
      noBehaviouralDiff: true,
    });
  });

  it("keeps an image manifest behavioural beside a Kotlin test, because the test keeps the change cluster-facing", () => {
    expect(
      hintsFor("no-behaviour-change", [
        file(WEB_TESTS[0] ?? ""),
        file("images/web/package.json"),
      ]).behaviouralPaths,
    ).toEqual(["images/web/package.json"]);
  });
});
