import { afterEach, describe, expect, it, vi } from "vitest";
import { HostUpdateReadError } from "./read-error.js";
import { publicPathGetter } from "./public-path-getter.js";

const PATH = "repos/corekraft/kore/issues?labels=vps-host-update-stop";
const URL = `https://api.github.com/${PATH}`;
const WHAT = "the stop switch issues";
const TIMEOUT_MS = 30_000;

const answering = (response: Response) =>
  vi.fn<typeof fetch>(async () => response);

const failingWith = (error: unknown) =>
  vi.fn<typeof fetch>(async () => {
    throw error;
  });

const readOf = (fetcher: typeof fetch) => publicPathGetter(fetcher)(PATH, WHAT);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("publicPathGetter", () => {
  it("sends a GET to the public GitHub API for the path", async () => {
    const fetcher = answering(new Response("[]", { status: 200 }));

    await readOf(fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe(URL);
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("GET");
  });

  it("sends only the accept and user-agent headers, with no authorization or cookie", async () => {
    vi.stubEnv("GH_TOKEN", "token-from-gh");
    vi.stubEnv("GITHUB_TOKEN", "token-from-github");
    const fetcher = answering(new Response("[]", { status: 200 }));

    await readOf(fetcher);

    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("cookie")).toBeNull();
    expect([...headers.keys()].sort()).toEqual(["accept", "user-agent"]);
  });

  it("gives the parsed answer of a 200 response", async () => {
    const fetcher = answering(
      new Response(JSON.stringify([{ number: 7 }]), { status: 200 }),
    );

    await expect(readOf(fetcher)).resolves.toEqual([{ number: 7 }]);
  });

  it("stops the request after 30 seconds", async () => {
    const signal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
    const fetcher = answering(new Response("[]", { status: 200 }));

    await readOf(fetcher);

    expect(timeout).toHaveBeenCalledWith(TIMEOUT_MS);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(signal);
  });
});

describe("publicPathGetter faults", () => {
  it("rethrows an unexpected error from the fetch unchanged", async () => {
    const bug = new RangeError("a programming fault");

    await expect(readOf(failingWith(bug))).rejects.toBe(bug);
  });

  it("rethrows an unexpected error from reading the body unchanged", async () => {
    const bug = new RangeError("a programming fault");
    const response = new Response("[]", { status: 200 });
    vi.spyOn(response, "json").mockRejectedValue(bug);

    await expect(readOf(answering(response))).rejects.toBe(bug);
  });
});

describe("publicPathGetter failures", () => {
  it.each([
    ["404", 404],
    ["403, a rate limit", 403],
    ["429, a rate limit", 429],
    ["500", 500],
  ])(
    "throws HostUpdateReadError naming the text for a status of %s",
    async (_case, status) => {
      const fetcher = answering(new Response("{}", { status }));

      const failure = readOf(fetcher);

      await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
      await expect(failure).rejects.toThrow(WHAT);
    },
  );

  it("throws HostUpdateReadError for an answer that is not JSON", async () => {
    const fetcher = answering(new Response("<html>", { status: 200 }));

    const failure = readOf(fetcher);

    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow(WHAT);
  });

  it("names an unfinished request, not bad JSON, when reading the body fails", async () => {
    const response = new Response("[]", { status: 200 });
    vi.spyOn(response, "json").mockRejectedValue(new TypeError("terminated"));

    const failure = readOf(answering(response));

    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow("did not finish");
    await expect(failure).rejects.not.toThrow("not JSON");
  });

  it("says GitHub failed, not to check the path, for a server status", async () => {
    const failure = readOf(answering(new Response("{}", { status: 503 })));

    await expect(failure).rejects.toThrow("GitHub failed");
    await expect(failure).rejects.not.toThrow("Check the path");
  });

  it("gives no rate limit advice for a status other than 403 or 429", async () => {
    const failure = readOf(answering(new Response("{}", { status: 404 })));

    await expect(failure).rejects.toThrow("GitHub answered 404");
    await expect(failure).rejects.not.toThrow("rate limit");
  });

  it("throws HostUpdateReadError for a network error", async () => {
    const failure = readOf(failingWith(new TypeError("fetch failed")));

    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow(WHAT);
  });

  it("throws HostUpdateReadError when the 30 second limit ends the request", async () => {
    const timedOut = new DOMException("timed out", "TimeoutError");

    const failure = readOf(failingWith(timedOut));

    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow(WHAT);
  });

  it("does not try a failed read again", async () => {
    const fetcher = answering(new Response("{}", { status: 503 }));

    await expect(readOf(fetcher)).rejects.toBeInstanceOf(HostUpdateReadError);

    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
