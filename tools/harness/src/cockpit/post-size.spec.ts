import { describe, expect, it } from "vitest";
import { sizeLinesOf, WARN_ABOVE_BYTES } from "./post-size.js";

describe("sizeLinesOf prints the body size in bytes and nothing else below the warning limit", () => {
  it("prints one size line for a body of 3312 ASCII bytes", () => {
    expect(sizeLinesOf("x".repeat(3312))).toEqual([
      "The post body is 3312 bytes.\n",
    ]);
  });

  it("counts a multi-byte character as its UTF-8 bytes, not as one", () => {
    expect(sizeLinesOf("é")).toEqual(["The post body is 2 bytes.\n"]);
  });

  it("prints no warning for a body of exactly 48 KiB", () => {
    expect(sizeLinesOf("x".repeat(WARN_ABOVE_BYTES))).toEqual([
      `The post body is ${WARN_ABOVE_BYTES} bytes.\n`,
    ]);
  });
});

describe("sizeLinesOf warns above the 48 KiB limit and names the fix", () => {
  it("adds a warning line for a body one byte over 48 KiB", () => {
    expect(sizeLinesOf("x".repeat(WARN_ABOVE_BYTES + 1))).toEqual([
      `The post body is ${WARN_ABOVE_BYTES + 1} bytes.\n`,
      `The post body is over the 48 KiB warning limit of ${WARN_ABOVE_BYTES} bytes. Split the post per service before the ingest route refuses a body over 64 KiB.\n`,
    ]);
  });

  it("sets the limit at 48 KiB, which is 49152 bytes", () => {
    expect(WARN_ABOVE_BYTES).toBe(49152);
  });
});
