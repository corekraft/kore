import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { add, file, withSides } from "./tooling.fixtures.js";

const path = "infra/catalog/versions.yaml";

const versions = (doc: Record<string, unknown>) => JSON.stringify(doc, null, 2);

const base = {
  tools: { node: "26.13.0", helm: "4.3.1" },
  actions: { checkout: "v4" },
};

const changedFile = (before: unknown, after: unknown) =>
  withSides(
    file(path, [[add("x")]]),
    versions(before as Record<string, unknown>),
    versions(after as Record<string, unknown>),
  );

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

  it("is not tooling when a key outside tools is added", () => {
    const after = { ...base, actions: { ...base.actions, setup: "v5" } };
    expect(isTooling(changedFile(base, after))).toBe(false);
  });

  it("is not tooling when an added tools key rides with a change elsewhere", () => {
    const after = {
      tools: { ...base.tools, "ast-grep": "0.40.0" },
      actions: { checkout: "v5" },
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
