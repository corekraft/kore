import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FOOTER } from "./release-support.js";

const CONFIG = new URL(
  "../../../../release-please-config.json",
  import.meta.url,
);

describe("release-please writes the declaration of a release pull request", () => {
  it("ends each body with the default footer, a blank line and the safety pattern", () => {
    const config = JSON.parse(readFileSync(CONFIG, "utf8")) as Record<
      string,
      unknown
    >;

    expect(config["pull-request-footer"]).toBe(
      `${FOOTER}\n\nSafety pattern: no-behaviour-change`,
    );
  });
});
