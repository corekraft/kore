// The server's answer to one request: the run's output, a decline, or a close when the bundle changed. The protocol is mocked; the runs are fakes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerRequest, type Serving } from "./serve-answer.js";
import { encodeReply, parseRequest } from "./serve-protocol.js";

vi.mock("./serve-protocol.js", () => ({
  encodeReply: vi.fn(),
  parseRequest: vi.fn(),
}));

const REQUEST = {
  argv: ["hook", "guard"],
  cwd: "/repo",
  env: {},
  stdin: "{}",
};

function servingWith(overrides: Partial<Serving> = {}): Serving {
  return {
    fingerprint: () => "bundle-1",
    execute: () => Promise.resolve({ code: 0, stdout: "", stderr: "" }),
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(parseRequest).mockReturnValue(REQUEST);
  vi.mocked(encodeReply).mockImplementation((reply) => JSON.stringify(reply));
});

describe("answering a run", () => {
  it("answers with the run's output and keeps serving", async () => {
    const execute = vi
      .fn()
      .mockResolvedValue({ code: 2, stdout: "", stderr: "blocked\n" });
    const answer = await answerRequest(
      "text",
      "bundle-1",
      servingWith({ execute }),
    );
    expect(execute).toHaveBeenCalledWith(REQUEST);
    expect(encodeReply).toHaveBeenCalledWith({
      kind: "output",
      code: 2,
      stdout: "",
      stderr: "blocked\n",
    });
    expect(answer.close).toBe(false);
  });

  it("answers a run that threw with exit 1 and its message, and keeps serving", async () => {
    const answer = await answerRequest(
      "text",
      "bundle-1",
      servingWith({
        execute: () => Promise.reject(new Error("runner broke")),
      }),
    );
    expect(encodeReply).toHaveBeenCalledWith({
      kind: "output",
      code: 1,
      stdout: "",
      stderr: "runner broke\n",
    });
    expect(answer.close).toBe(false);
  });
});

describe("declining a request", () => {
  it("declines and closes, without running anything, once the bundle has been rebuilt", async () => {
    const execute = vi.fn();
    const answer = await answerRequest(
      "text",
      "bundle-1",
      servingWith({ fingerprint: () => "bundle-2", execute }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(encodeReply).toHaveBeenCalledWith({ kind: "decline" });
    expect(answer.close).toBe(true);
  });

  it("declines and closes when the bundle can no longer be read", async () => {
    const execute = vi.fn();
    const answer = await answerRequest(
      "text",
      "bundle-1",
      servingWith({
        fingerprint: () => {
          throw new Error("gone");
        },
        execute,
      }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(answer.close).toBe(true);
  });

  it("declines without closing a request it cannot read, and runs nothing", async () => {
    vi.mocked(parseRequest).mockReturnValue(undefined);
    const execute = vi.fn();
    const answer = await answerRequest(
      "garbage",
      "bundle-1",
      servingWith({ execute }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(encodeReply).toHaveBeenCalledWith({ kind: "decline" });
    expect(answer.close).toBe(false);
  });
});
