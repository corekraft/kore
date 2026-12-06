import { describe, expect, it } from "vitest";
import { PageError } from "./page-error.js";

class OtherDomainError extends Error {}

describe("a PageError carries its message", () => {
  it("keeps the message it was made with, exactly", () => {
    const error = new PageError(
      "decision page refused: it loads a script from the network",
    );
    expect(error.message).toBe(
      "decision page refused: it loads a script from the network",
    );
  });

  it("is an Error, so a caller that catches Error still catches it", () => {
    expect(new PageError("x")).toBeInstanceOf(Error);
  });
});

describe("a PageError is a distinct error type", () => {
  it("can be thrown and caught as a PageError, with its message", () => {
    expect(() => {
      throw new PageError("the page lacks a Your options section");
    }).toThrow(PageError);

    expect(() => {
      throw new PageError("the page lacks a Your options section");
    }).toThrow("the page lacks a Your options section");
  });

  it("is not matched by a plain Error or by another domain's error", () => {
    expect(new Error("x")).not.toBeInstanceOf(PageError);
    expect(new OtherDomainError("x")).not.toBeInstanceOf(PageError);
  });
});
