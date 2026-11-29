import { describe, expect, it, vi } from "vitest";
import { ProductsError } from "../products/index.js";
import { testHarness } from "../testing/index.js";
import { guardRefusals, repoOf } from "./products-support.js";

vi.mock("../products/index.js", () => ({
  ProductsError: class extends Error {},
}));

/** A command context over a fake harness, with the given options and output mode. */
function contextWith(options: Record<string, string | boolean>, json = false) {
  const h = testHarness({});
  return { h, context: { deps: h.deps, json, options } };
}

describe("repoOf", () => {
  it("returns the --repo value, trimmed", () => {
    expect(repoOf({ repo: "  corekraft/kore " }, "why")).toBe("corekraft/kore");
  });

  it("refuses a missing or blank --repo, naming the reason and the flag to rerun with", () => {
    expect(() => repoOf({}, "the check reads a repository.")).toThrow(
      "Missing --repo: the check reads a repository. Rerun with --repo <owner/name>.",
    );
    expect(() => repoOf({ repo: "   " }, "why")).toThrow(ProductsError);
  });
});

describe("guardRefusals", () => {
  it("returns the exit code of the run it wraps, and writes nothing when the run succeeds", async () => {
    const { h, context } = contextWith({});

    const code = await guardRefusals(context, () => Promise.resolve(0));

    expect(code).toBe(0);
    expect(h.err()).toBe("");
  });

  it("reports a refusal on stderr as its message, and exits 1", async () => {
    const { h, context } = contextWith({});

    const code = await guardRefusals(context, () =>
      Promise.reject(new ProductsError("the table is malformed")),
    );

    expect(code).toBe(1);
    expect(h.err()).toBe("the table is malformed\n");
  });

  it("reports a refusal as one JSON object under --json", async () => {
    const { h, context } = contextWith({}, true);

    const code = await guardRefusals(context, () =>
      Promise.reject(new ProductsError("the table is malformed")),
    );

    expect(code).toBe(1);
    expect(h.err()).toBe('{"error":"the table is malformed"}\n');
  });

  it("rethrows an error that is not a products refusal, since that is a bug", async () => {
    const { context } = contextWith({});

    await expect(
      guardRefusals(context, () => Promise.reject(new TypeError("a bug"))),
    ).rejects.toThrow(TypeError);
  });
});
