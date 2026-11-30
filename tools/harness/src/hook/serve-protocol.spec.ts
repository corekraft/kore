// The hook server's wire format: one JSON request from the client, one JSON reply from the server. Pure.
import { describe, expect, it } from "vitest";
import {
  encodeReply,
  parseReply,
  parseRequest,
  type HookRequest,
} from "./serve-protocol.js";

const REQUEST: HookRequest = {
  argv: ["hook", "guard"],
  cwd: "/repo",
  env: { CLAUDE_PROJECT_DIR: "/repo" },
  stdin: '{"tool_name":"Bash"}',
};

describe("hook server request", () => {
  it("reads back the request the client sent", () => {
    expect(parseRequest(JSON.stringify(REQUEST))).toEqual(REQUEST);
  });

  it("carries the client's own CPU so far, so the server can charge the whole call", () => {
    const withClient = { ...REQUEST, clientMs: 88.5 };
    expect(parseRequest(JSON.stringify(withClient))).toEqual(withClient);
  });

  it.each([
    ["text that is not JSON", "not json"],
    [
      "a client CPU that is not a number",
      JSON.stringify({ ...REQUEST, clientMs: "9" }),
    ],
    [
      "a client CPU that is negative",
      JSON.stringify({ ...REQUEST, clientMs: -1 }),
    ],
    ["a request with no argv", JSON.stringify({ ...REQUEST, argv: undefined })],
    ["an argv that holds a number", JSON.stringify({ ...REQUEST, argv: [1] })],
    ["a cwd that is not text", JSON.stringify({ ...REQUEST, cwd: 3 })],
    [
      "an env with a value that is not text",
      JSON.stringify({ ...REQUEST, env: { A: 1 } }),
    ],
    ["an env that is a list", JSON.stringify({ ...REQUEST, env: [] })],
    ["a stdin that is not text", JSON.stringify({ ...REQUEST, stdin: null })],
    ["JSON that is not an object", "[]"],
    ["JSON null", "null"],
  ])("refuses %s, so the client runs the bundle instead", (_, text) => {
    expect(parseRequest(text)).toBeUndefined();
  });
});

describe("hook server reply", () => {
  it("round-trips an output reply, its code, stdout and stderr", () => {
    const reply = {
      kind: "output" as const,
      code: 2,
      stdout: "",
      stderr: "blocked\n",
    };
    expect(parseReply(encodeReply(reply))).toEqual(reply);
  });

  it("round-trips a decline", () => {
    expect(parseReply(encodeReply({ kind: "decline" }))).toEqual({
      kind: "decline",
    });
  });

  it.each([
    ["text that is not JSON", "nope"],
    ["an unknown kind", JSON.stringify({ kind: "maybe" })],
    [
      "an output with no code",
      JSON.stringify({ kind: "output", stdout: "", stderr: "" }),
    ],
    [
      "an output whose stdout is not text",
      JSON.stringify({ kind: "output", code: 0, stdout: 1, stderr: "" }),
    ],
    [
      "an output whose code is not a whole number",
      JSON.stringify({ kind: "output", code: 0.5, stdout: "", stderr: "" }),
    ],
    ["an empty reply", ""],
  ])("refuses %s, which the client treats as unavailable", (_, text) => {
    expect(parseReply(text)).toBeUndefined();
  });
});
