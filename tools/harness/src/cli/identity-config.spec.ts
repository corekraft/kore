import { expect, it, vi } from "vitest";
import { IdentityConfigComparer } from "./identity-config.js";

it.each([
  ["chart/values.yaml", true],
  ["config.yml", true],
  ["config.json", true],
  ["chart/templates/config.yaml", false],
  ["script.sh", false],
])("routes %s only if it is plain YAML or JSON", (path, matches) => {
  expect(new IdentityConfigComparer(vi.fn()).matches(path)).toBe(matches);
});

it.each([
  ['{"name":"cat"}\n', null],
  ['{"name":"car"}\n', "parsed values differ"],
])(
  "uses the pinned parser output as the identity result",
  (parsedHead, reason) => {
    const run = vi
      .fn()
      .mockReturnValueOnce('{"name":"cat"}\n')
      .mockReturnValueOnce(parsedHead);
    const readBlob = vi
      .fn()
      .mockReturnValueOnce("name: cat # note\n")
      .mockReturnValueOnce("name: cat\n");
    const comparer = new IdentityConfigComparer(run);
    const args = ["-o=json", "-I=0", "explode(.) | sort_keys(..)", "-"];
    expect(
      comparer.compare(
        { path: "config.yml", before: "old", after: "new" },
        { base: "base", head: "head", readBlob },
      ),
    ).toBe(reason);
    expect(readBlob.mock.calls).toEqual([["old"], ["new"]]);
    expect(run.mock.calls).toEqual([
      ["yq", args, "name: cat # note\n"],
      ["yq", args, "name: cat\n"],
    ]);
  },
);

it("refuses malformed JSON before invoking the YAML-capable parser", () => {
  const run = vi.fn();
  const readBlob = vi.fn().mockReturnValue("name: cat\n");
  const comparer = new IdentityConfigComparer(run);
  expect(() =>
    comparer.compare(
      { path: "config.json", before: "old", after: "new" },
      { base: "base", head: "head", readBlob },
    ),
  ).toThrow("invalid JSON");
  expect(run).not.toHaveBeenCalled();
});
