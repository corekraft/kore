import { describe, expect, it } from "vitest";
import { readReleaseConfig } from "./release-config.js";
import {
  CONFIG,
  FOOTER,
  HEADER,
  SECTIONS,
  refusalOf,
} from "./release-support.js";

const read = (change: Record<string, unknown>) =>
  readReleaseConfig(JSON.stringify({ ...CONFIG, ...change }));

describe("the release config that the proof reads", () => {
  it("takes the sections and the release-please header and footer", () => {
    expect(read({})).toEqual({
      patchForFeature: false,
      sections: SECTIONS,
      header: HEADER,
      footer: FOOTER,
    });
  });

  it("takes the header, the footer and the bump from the config", () => {
    expect(
      read({
        "bump-patch-for-minor-pre-major": true,
        "pull-request-header": "Release",
        "pull-request-footer": "End",
        packages: { ".": {} },
      }),
    ).toEqual({
      patchForFeature: true,
      sections: SECTIONS,
      header: "Release",
      footer: "End",
    });
  });

  it.each([
    [{ "release-as": "1.0.0" }, "release-as"],
    [{ versioning: "always-bump-patch" }, "versioning"],
    [{ "release-type": "node" }, "release-type"],
    [{ "include-v-in-tag": false }, "include-v-in-tag"],
    [{ "include-component-in-tag": true }, "include-component-in-tag"],
    [{ "pull-request-footer": 3 }, "pull-request-footer"],
    [{ packages: { ".": {}, tools: {} } }, "packages"],
    [{ packages: { ".": { "release-as": "1.0.0" } } }, "packages"],
  ])("refuses the config %o under rule 19", (change, key) => {
    expect(refusalOf(() => read(change))).toEqual({
      rule: 19,
      reason: `release-please-config.json on main holds "${key}", which the proof does not read`,
    });
  });

  it.each([undefined, "not json", "[]", "{}"])(
    "refuses the config text %j under rule 19",
    (text) => {
      expect(refusalOf(() => readReleaseConfig(text))).toEqual({
        rule: 19,
        reason: "main holds no readable release-please-config.json",
      });
    },
  );
});
