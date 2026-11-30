import { describe, expect, it } from "vitest";
import { noteForLine } from "./hc-line-note.js";

describe("noteForLine: the note the watch logs for a line hc printed that is no event", () => {
  it("quotes a plain line, so the log shows where it starts and ends", () => {
    expect(noteForLine("garbage")).toBe('"garbage"');
  });

  it("escapes control characters, so the note stays on one log line", () => {
    const note = noteForLine("a\u0007b\nc");
    expect(note).not.toContain("\u0007");
    expect(note).not.toContain("\n");
    expect(note).toContain("\\n");
  });

  it("redacts the value of a JSON key that looks like a secret, and keeps the key", () => {
    const note = noteForLine('{"jsonrpc":"2.0","token":"s3cr3t value"}');
    expect(note).not.toContain("s3cr3t");
    expect(note).toContain("token");
    expect(note).toContain("[redacted]");
    expect(note).toContain("jsonrpc");
  });

  it("redacts the value of a key=value or key: value pair that looks like a secret", () => {
    const note = noteForLine("API_KEY=abc123xyz password: hunter2");
    expect(note).not.toContain("abc123xyz");
    expect(note).not.toContain("hunter2");
    expect(note).toContain("API_KEY=[redacted]");
    expect(note).toContain("password: [redacted]");
  });

  it("redacts a token by its shape, wherever it sits in the line", () => {
    const token = "ghp_" + "a".repeat(36);
    const note = noteForLine("pushed with " + token + " to main");
    expect(note).not.toContain(token);
    expect(note).toContain("[redacted]");
  });

  it("redacts a bearer credential", () => {
    const note = noteForLine("Authorization was Bearer abc.def-ghi_jkl");
    expect(note).not.toContain("abc.def-ghi_jkl");
  });

  it("redacts a long run of token characters with no spaces, as a possible secret", () => {
    const run = "Q".repeat(48);
    expect(noteForLine("blob " + run)).not.toContain(run);
  });

  it("redacts a secret value before it cuts the line, so no part of it is shown", () => {
    const note = noteForLine('{"token":"' + "word ".repeat(80) + '"}');
    expect(note).not.toContain("word");
    expect(note).toContain("[redacted]");
  });

  it("cuts a long line to 200 characters, and says how many it cut", () => {
    const note = noteForLine("event ".repeat(100));
    expect(note).toContain("400 more characters");
    expect(note.length).toBeLessThan(260);
  });

  it("leaves a short line with no secret-looking value as it is", () => {
    expect(noteForLine('{"method":"event","type":"status"}')).toBe(
      '"{\\"method\\":\\"event\\",\\"type\\":\\"status\\"}"',
    );
  });
});
