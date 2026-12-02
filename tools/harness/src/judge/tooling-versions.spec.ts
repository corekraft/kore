import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { add, file, withSides } from "./tooling.fixtures.js";

const path = "infra/catalog/versions.yaml";

const versions = (doc: object) => JSON.stringify(doc, null, 2);

const base = {
  tools: { node: "26.13.0", helm: "4.3.1" },
  actions: { checkout: "v4" },
};

const changedFile = (before: object, after: object) =>
  withSides(file(path, [[add("x")]]), versions(before), versions(after));

describe("isTooling: infra/catalog/versions.yaml, judged on the parsed file", () => {
  it("is tooling when the diff only adds a tools key", () => {
    const after = { ...base, tools: { ...base.tools, "ast-grep": "0.40.0" } };
    expect(isTooling(changedFile(base, after))).toBe(true);
  });

  it("is not tooling when a tools pin changes", () => {
    const after = { ...base, tools: { ...base.tools, node: "26.14.0" } };
    expect(isTooling(changedFile(base, after))).toBe(false);
  });

  it("is not tooling when a tools pin is removed", () => {
    const after = { ...base, tools: { node: "26.13.0" } };
    expect(isTooling(changedFile(base, after))).toBe(false);
  });

  it("is tooling when an actions key is added or changed", () => {
    const added = { ...base, actions: { ...base.actions, setup: "v5" } };
    const changed = { ...base, actions: { checkout: "v5" } };
    expect(isTooling(changedFile(base, added))).toBe(true);
    expect(isTooling(changedFile(base, changed))).toBe(true);
  });

  it("is not tooling when a key outside tools and actions is added", () => {
    const after = { ...base, other: { a: "1" } };
    expect(isTooling(changedFile(base, after))).toBe(false);
  });

  it("is not tooling when an added tools key rides with a change elsewhere", () => {
    const after = {
      tools: { ...base.tools, "ast-grep": "0.40.0" },
      actions: { checkout: "v5" },
      other: 1,
    };
    expect(isTooling(changedFile(base, after))).toBe(false);
  });

  it("is not tooling without both sides", () => {
    expect(isTooling(file(path, [[add("x")]]))).toBe(false);
  });

  it("is not tooling when a side does not parse", () => {
    expect(
      isTooling(withSides(file(path, [[add("x")]]), "{", versions(base))),
    ).toBe(false);
  });
});
