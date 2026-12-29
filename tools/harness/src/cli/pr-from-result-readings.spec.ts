import { describe, expect, it } from "vitest";
import { readingsOf, secretFoundIn } from "./pr-from-result-readings.js";

const fakeSecret = (): string => ["ghp", "_", "a".repeat(36)].join("");
const latin1 = (text: string): Buffer => Buffer.from(text, "latin1");
const fakeToken = (): string => ["sk", "ant", ""].join("-") + "a".repeat(20);

describe("the secret forms in the plain text of a file", () => {
  it("finds a secret that the text holds in plain form", () => {
    expect(secretFoundIn(latin1(`key = ${fakeSecret()}\n`))).toBe(true);
  });

  it("finds nothing in plain text that holds no secret form", () => {
    expect(secretFoundIn(latin1("ghp_short and plain words\n"))).toBe(false);
  });
});

describe("the decoded readings of a file, base64 and hex", () => {
  it("finds a secret written in base64, at each offset of up to three extra characters", () => {
    const encoded = Buffer.from(fakeSecret()).toString("base64");
    [0, 1, 2, 3].forEach((extra) => {
      const text = `${"x".repeat(extra)}${encoded}`;
      expect(secretFoundIn(latin1(text)), `offset ${extra}`).toBe(true);
    });
  });

  it("finds a secret written in hex", () => {
    const encoded = Buffer.from(fakeSecret()).toString("hex");
    expect(secretFoundIn(latin1(encoded))).toBe(true);
  });
});

describe("the decoded readings of a file, base64url and percent-encoding", () => {
  it("finds a secret written in base64url, whose text holds the characters - or _", () => {
    const encoded = [...Array(256).keys()]
      .map((code) =>
        Buffer.concat([
          Buffer.from([code]),
          Buffer.from(fakeSecret(), "latin1"),
        ]).toString("base64url"),
      )
      .find((text) => /[-_]/u.test(text));
    expect(encoded).toBeDefined();
    expect(secretFoundIn(latin1(encoded ?? ""))).toBe(true);
  });

  it("finds a secret that percent-encoding hides", () => {
    const encoded = fakeSecret().replace(/_/gu, "%5F");
    expect(secretFoundIn(latin1(encoded))).toBe(true);
  });
});

describe("the joined readings of a file, where a backslash and a line break split a secret", () => {
  it("finds a secret that a backslash and a line break split", () => {
    const secret = fakeSecret();
    const split = `${secret.slice(0, 10)}\\\n${secret.slice(10)}`;
    expect(secretFoundIn(latin1(split))).toBe(true);
  });

  it("returns the text itself as the first reading, in latin-1 bytes", () => {
    const [first] = readingsOf(latin1("plain"));
    expect(first?.toString("latin1")).toBe("plain");
  });
});

describe("the credential forms, which need a mark as well as the form", () => {
  it("finds a credential token with the prefix that the marks name", () => {
    expect(secretFoundIn(latin1(`token=${fakeToken()}`))).toBe(true);
  });

  it("finds an OAuth block that starts with claudeAiOauth", () => {
    expect(secretFoundIn(latin1('claudeAiOauth": {\n'))).toBe(true);
  });

  it("finds an access token value that follows accessToken", () => {
    const value = "b".repeat(20);
    expect(secretFoundIn(latin1(`accessToken": "${value}"`))).toBe(true);
  });

  it("finds nothing when a line is only a value of 20 characters with no mark", () => {
    expect(secretFoundIn(latin1(`value: "${"b".repeat(20)}"`))).toBe(false);
  });
});
