import { describe, expect, it, vi } from "vitest";
import { tokenAnswer } from "./token-answer.js";

const SECRET = ["made", "up", "secret"].join("-");
const TOKEN = ["made", "up", "token"].join("-");
const CLIENT = { tokenUrl: "https://issuer.test/token", clientId: "lane" };
const silent = (cause: string) =>
  `The token endpoint gave no token answer (${cause}). Check the token URL and the network, then ask again.`;
const failed = (code: string) =>
  Object.assign(new Error(`cannot send ${SECRET}`), { code });
const ABSENT =
  "The credential agent-runtime-client-secret is absent or empty. A person seals the client secret on this host, then restarts the unit.";

const endpoint = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(body), { status }),
  );

const ask = (fetcher: typeof fetch, stored = `${SECRET}\n`) =>
  tokenAnswer(
    { readFile: vi.fn(async () => stored), fetch: fetcher },
    CLIENT,
    "/run/credentials",
  );

describe("tokenAnswer", () => {
  it("gives the caller the access token and never the client secret", async () => {
    const readFile = vi.fn(async () => `${SECRET}\n`);
    const fetcher = endpoint(200, { access_token: TOKEN, expires_in: 300 });

    const answer = await tokenAnswer(
      { readFile, fetch: fetcher },
      CLIENT,
      "/run/credentials",
    );

    expect(answer).toEqual({ accessToken: TOKEN, expiresIn: 300 });
    expect(readFile).toHaveBeenCalledWith(
      "/run/credentials/agent-runtime-client-secret",
    );
    const [url, request] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://issuer.test/token");
    expect(request).toMatchObject({ method: "POST", redirect: "error" });
    expect((request?.body as URLSearchParams | undefined)?.toString()).toBe(
      `grant_type=client_credentials&client_id=lane&client_secret=${SECRET}`,
    );
  });

  it("gives no token and asks no endpoint when the credential is absent", async () => {
    const fetcher = endpoint(200, {});
    const readFile = vi.fn(async () => Promise.reject(failed("ENOENT")));

    const answer = await tokenAnswer(
      { readFile, fetch: fetcher },
      CLIENT,
      "/run/credentials",
    );

    expect(answer).toEqual({ error: ABSENT });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("names the code of a credential that it cannot read", async () => {
    const readFile = vi.fn(async () => Promise.reject(failed("EACCES")));

    const answer = await tokenAnswer(
      { readFile, fetch: endpoint(200, {}) },
      CLIENT,
      "/run/credentials",
    );

    expect(answer).toEqual({
      error:
        "Cannot read the credential agent-runtime-client-secret: EACCES. Check the credential settings of the unit, then restart it.",
    });
  });

  it("gives no token when the credential is empty", async () => {
    expect(await ask(endpoint(200, {}), "\n")).toEqual({ error: ABSENT });
  });
});

describe("tokenAnswer endpoint failures", () => {
  it("gives no token and repeats no endpoint text when the endpoint refuses the client", async () => {
    const answer = await ask(endpoint(401, { error_description: SECRET }));

    expect(answer).toEqual({
      error:
        "The token endpoint refused the client with status 401. Check that the client is on and that the credential holds its current secret.",
    });
  });

  it("points to the URL and the endpoint when the endpoint itself fails", async () => {
    expect(await ask(endpoint(503, {}))).toEqual({
      error:
        "The token endpoint answered with status 503. Check the token URL and the endpoint, then ask again.",
    });
  });

  it("names the kind and code of a failed request and never its text", async () => {
    const error = Object.assign(new TypeError(`cannot send ${SECRET}`), {
      cause: failed("ENOTFOUND"),
    });
    const fetcher = vi.fn<typeof fetch>(async () => Promise.reject(error));

    expect(await ask(fetcher)).toEqual({
      error: silent("TypeError ENOTFOUND"),
    });
  });

  it("names the kind of an answer that is not JSON", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("<html>"));

    expect(await ask(fetcher)).toEqual({ error: silent("SyntaxError") });
  });

  it("gives no token when the answer holds no access token", async () => {
    expect(await ask(endpoint(200, { expires_in: 300 }))).toEqual({
      error:
        "The token endpoint answered with no access token. Check the token URL, then ask again.",
    });
  });
});
