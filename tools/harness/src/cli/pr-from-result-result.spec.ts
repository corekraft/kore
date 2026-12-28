import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { checkedDigest, resultOf } from "./pr-from-result-result.js";
import { sumOf } from "./pr-from-result-sum.js";
import {
  BASE,
  DIGEST,
  OTHER_DIGEST,
  RESULT,
  TICKET,
} from "./pr-from-result-support.js";

const FILE = "docs/a.md";
const CONTENT = "first\n";

const resultWith = (value: unknown) => {
  const { context } = fakeContext({ operand: RESULT });
  const readFile = vi.fn(async () => JSON.stringify(value));
  Object.assign(context.deps, {
    fs: { readFile } as unknown as FileSystem,
    cwd: "/repo",
  });
  return context;
};

const validResult = (overrides: Record<string, unknown> = {}) => {
  const files = [
    {
      path: FILE,
      mode: "100644",
      content: Buffer.from(CONTENT).toString("base64"),
    },
  ];
  const digest = sumOf(TICKET, BASE, [
    { path: FILE, content: Buffer.from(CONTENT) },
  ]);
  return { ticket: TICKET, base: BASE, digest, files, named: [], ...overrides };
};

describe("the facts of a result, read at its operand", () => {
  it("returns the ticket, base, digest, the changed paths and the written paths", async () => {
    const facts = await resultOf(resultWith(validResult()));

    expect(facts).toEqual({
      file: "/inputs/result-9304.json",
      ticket: TICKET,
      base: BASE,
      digest: sumOf(TICKET, BASE, [
        { path: FILE, content: Buffer.from(CONTENT) },
      ]),
      paths: [FILE],
      written: [FILE],
    });
  });

  it("lists a deleted file among the changed paths, and not among the written ones", async () => {
    const facts = await resultOf(
      resultWith(
        validResult({
          files: [{ path: "docs/gone.md", mode: "100644", deleted: true }],
          digest: sumOf(TICKET, BASE, [
            { path: "docs/gone.md", deleted: true },
          ]),
        }),
      ),
    );

    expect(facts.paths).toEqual(["docs/gone.md"]);
    expect(facts.written).toEqual([]);
  });

  it("refuses a digest that is not the sum of the files, in one sentence, so nothing is unpacked", async () => {
    await expect(
      resultOf(resultWith(validResult({ digest: OTHER_DIGEST }))),
    ).rejects.toThrow(
      "The result's digest does not match its files, so nothing was unpacked; recompute the digest from the files, then rerun.",
    );
  });

  it("refuses a written file whose content is not base64 text", async () => {
    await expect(
      resultOf(
        resultWith(validResult({ files: [{ path: FILE, mode: "100644" }] })),
      ),
    ).rejects.toThrow("A written file in the result has no base64 content");
  });

  it("refuses a ticket that is not a positive whole number", async () => {
    await expect(
      resultOf(resultWith(validResult({ ticket: 0 }))),
    ).rejects.toThrow("The result's ticket is not a positive whole number");
  });

  it("refuses a base that is not a full 40-character commit id", async () => {
    await expect(
      resultOf(resultWith(validResult({ base: "main" }))),
    ).rejects.toThrow("The result's base is not a full 40-character commit id");
  });

  it("refuses a result file that is not JSON", async () => {
    const { context } = fakeContext({ operand: RESULT });
    Object.assign(context.deps, {
      fs: { readFile: vi.fn(async () => "{") } as unknown as FileSystem,
      cwd: "/repo",
    });

    await expect(resultOf(context)).rejects.toThrow(
      "The result file is not JSON",
    );
  });

  it("refuses a command with no result operand", async () => {
    const { context } = fakeContext({ operand: undefined });

    await expect(resultOf(context)).rejects.toThrow("Missing the result file,");
  });
});

describe("the files list of a result, read at its operand", () => {
  it("refuses a file that is null in the files list, with the refusal for a file with no string path", async () => {
    await expect(
      resultOf(resultWith(validResult({ files: [null] }))),
    ).rejects.toThrow(
      "A file in the result has no string path, so nothing was unpacked; give each file a string path, then rerun.",
    );
  });
});

describe("the changed paths that the command may print, in the allowed set", () => {
  const withPath = (path: string) => {
    const content = Buffer.from(CONTENT);
    const files = [
      { path, mode: "100644", content: content.toString("base64") },
    ];
    const digest = sumOf(TICKET, BASE, [{ path, content }]);
    return resultWith(validResult({ files, digest }));
  };

  it.each([
    ["a semicolon", "docs/a;rm.md"],
    ["a command substitution", "docs/$(id).md"],
    ["a backtick", "docs/`id`.md"],
    ["a space", "docs/a b.md"],
    ["a double quote", 'docs/a"b.md'],
    ["a single quote", "docs/a'b.md"],
    ["a path part that starts with a hyphen", "docs/-x.md"],
    ["a file name that starts with a hyphen", "-x.md"],
  ])(
    "refuses a changed path with %s, in one sentence, before anything is unpacked",
    async (_label, path) => {
      await expect(resultOf(withPath(path))).rejects.toThrow(
        /^Changed file number 1 of the result holds a character outside the allowed set, so nothing was unpacked; .*\.$/u,
      );
    },
  );

  it("accepts a changed path made of letters, digits, dots, underscores, hyphens, slashes and commas", async () => {
    await expect(
      resultOf(withPath("docs/A_b-1.9,c/d.md")),
    ).resolves.toMatchObject({ written: ["docs/A_b-1.9,c/d.md"] });
  });
});

describe("a changed file that holds a secret form, in its content or its path", () => {
  const fakeSecret = ["ghp", "_", "a".repeat(36)].join("");

  it("refuses a written file whose base64 reading holds a secret, before anything is unpacked", async () => {
    const content = Buffer.from(Buffer.from(fakeSecret).toString("base64"));
    const files = [
      { path: FILE, mode: "100644", content: content.toString("base64") },
    ];
    const digest = sumOf(TICKET, BASE, [{ path: FILE, content }]);
    await expect(
      resultOf(resultWith(validResult({ files, digest }))),
    ).rejects.toThrow(
      /^Changed file number 1 of the result holds a secret form in its path or its content, so nothing was unpacked; .*\.$/u,
    );
  });

  it("refuses a changed path whose base64 reading holds a secret", async () => {
    const path = `docs/${Buffer.from(fakeSecret).toString("base64url")}.md`;
    const content = Buffer.from(CONTENT);
    const files = [
      { path, mode: "100644", content: content.toString("base64") },
    ];
    const digest = sumOf(TICKET, BASE, [{ path, content }]);
    await expect(
      resultOf(resultWith(validResult({ files, digest }))),
    ).rejects.toThrow("holds a secret form in its path or its content");
  });

  it("accepts a written file whose content holds no secret form", async () => {
    await expect(resultOf(resultWith(validResult()))).resolves.toMatchObject({
      written: [FILE],
    });
  });
});

describe("the digest that a reader gives with --digest", () => {
  const facts = { digest: DIGEST } as Parameters<typeof checkedDigest>[0];

  it("is absent when no --digest is given", () => {
    expect(checkedDigest(facts, undefined)).toBeUndefined();
  });

  it("is returned when it is the result's digest", () => {
    expect(checkedDigest(facts, DIGEST)).toBe(DIGEST);
  });

  it("is refused when it is not the result's digest, and names both", () => {
    expect(() => checkedDigest(facts, OTHER_DIGEST)).toThrow(
      `The --digest ${OTHER_DIGEST} does not match the result's digest ${DIGEST}, so nothing was installed or committed; pass the digest that the unpack step printed.`,
    );
  });
});
