import { expect, it, vi } from "vitest";
import { IdentityVerdictError } from "./identity-check.js";
import { IdentityConfigComparer } from "./identity-config.js";

it.each([
  ["chart/values.yaml", "yaml"],
  ["config.yml", "yaml"],
  ["config.json", "json"],
  ["chart/templates/config.yaml", null],
  ["script.sh", null],
])(
  "reports the language of %s only if it is plain YAML or JSON",
  (path, language) => {
    expect(new IdentityConfigComparer(vi.fn()).language(path)).toBe(language);
  },
);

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
  ).toThrow(IdentityVerdictError);
  expect(run).not.toHaveBeenCalled();
});
