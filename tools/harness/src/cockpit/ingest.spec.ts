import { describe, expect, it, vi } from "vitest";
import { ingestUrlOf, postSnapshotOf, requestOidcTokenOf } from "./ingest.js";

const NONPROD_INGEST =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots";
const PROD_INGEST =
  "https://undercurrent.platform.corekraft.ca/api/cockpit/snapshots";
const OLD_INGEST = "https://ingest.example.test/cockpit/snapshot";

describe("the ingest address of the cockpit publishers", () => {
  it("refuses to post when neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set, and names the target to set", () => {
    expect(ingestUrlOf({})).toStrictEqual({
      ok: false,
      problem:
        "Neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set. Set COCKPIT_TARGET to nonprod or prod, or set COCKPIT_INGEST_URL, then run the command again. Nothing is posted.",
    });
  });

  it("posts to the nonprod ingest address when the target is nonprod", () => {
    expect(ingestUrlOf({ COCKPIT_TARGET: "nonprod" })).toStrictEqual({
      ok: true,
      url: NONPROD_INGEST,
    });
  });

  it("posts to the prod ingest address when the target is prod", () => {
    expect(ingestUrlOf({ COCKPIT_TARGET: "prod" })).toStrictEqual({
      ok: true,
      url: PROD_INGEST,
    });
  });

  it("refuses a target that is neither nonprod nor prod, and names the two targets", () => {
    expect(ingestUrlOf({ COCKPIT_TARGET: "staging" })).toStrictEqual({
      ok: false,
      problem:
        'COCKPIT_TARGET is "staging", which is not a target. Set it to nonprod or prod, or unset it to use COCKPIT_INGEST_URL if it is set, then run the command again. Nothing is posted.',
    });
  });

  it("refuses an empty target instead of falling back to nonprod", () => {
    expect(ingestUrlOf({ COCKPIT_TARGET: "" }).ok).toBe(false);
  });

  it("posts to the address of COCKPIT_INGEST_URL when only that variable is set", () => {
    expect(ingestUrlOf({ COCKPIT_INGEST_URL: OLD_INGEST })).toStrictEqual({
      ok: true,
      url: OLD_INGEST,
    });
  });

  it("refuses to post when COCKPIT_INGEST_URL is empty and no target is set", () => {
    expect(ingestUrlOf({ COCKPIT_INGEST_URL: "" }).ok).toBe(false);
  });

  it("uses COCKPIT_TARGET and ignores COCKPIT_INGEST_URL when both are set", () => {
    expect(
      ingestUrlOf({ COCKPIT_TARGET: "prod", COCKPIT_INGEST_URL: OLD_INGEST }),
    ).toStrictEqual({ ok: true, url: PROD_INGEST });
  });
});

const REQUEST_URL = "https://token.example.test/oidc?run=7";
const REQUEST_TOKEN = "runner-request-secret";
const OIDC_TOKEN = "oidc-token-secret";

const RUNNER_ENV = {
  ACTIONS_ID_TOKEN_REQUEST_URL: REQUEST_URL,
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: REQUEST_TOKEN,
};

type Fetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

function fetchAnswering(status: number, body = "") {
  return vi.fn<Fetch>(async () => new Response(body, { status }));
}

describe("requestOidcTokenOf asks the runner for a token with the Undercurrent audience", () => {
  it("calls the request URL with the audience added, sends the runner's bearer token and returns the value", async () => {
    const fetch = fetchAnswering(200, JSON.stringify({ value: OIDC_TOKEN }));

    const result = await requestOidcTokenOf(RUNNER_ENV, fetch);

    const [url, init] = fetch.mock.calls[0]!;
    expect({
      result,
      url: String(url),
      headers: init?.headers,
    }).toEqual({
      result: { ok: true, token: OIDC_TOKEN },
      url: "https://token.example.test/oidc?run=7&audience=undercurrent-cockpit",
      headers: { authorization: `Bearer ${REQUEST_TOKEN}` },
    });
  });

  it("refuses with the missing variable's name and makes no request when the runner gives no request URL", async () => {
    const fetch = fetchAnswering(200);

    const result = await requestOidcTokenOf(
      { ACTIONS_ID_TOKEN_REQUEST_TOKEN: REQUEST_TOKEN },
      fetch,
    );

    expect({ result, calls: fetch.mock.calls.length }).toEqual({
      result: {
        ok: false,
        problem:
          "ACTIONS_ID_TOKEN_REQUEST_URL is not set. The token comes from the GitHub Actions runner, so run this in a workflow with id-token: write permission.",
      },
      calls: 0,
    });
  });

  it("refuses with the status and no token value when the runner refuses the request", async () => {
    const fetch = fetchAnswering(403, "denied");

    const result = await requestOidcTokenOf(RUNNER_ENV, fetch);

    expect({
      result,
      leaksToken: JSON.stringify(result).includes(REQUEST_TOKEN),
    }).toEqual({
      result: {
        ok: false,
        problem:
          "The GitHub OIDC token request failed with status 403. Check that the workflow grants id-token: write.",
      },
      leaksToken: false,
    });
  });
});

describe("postSnapshotOf sends the snapshot as JSON with the token as bearer token", () => {
  it("posts the body to the ingest URL and returns the status on success", async () => {
    const fetch = fetchAnswering(202);

    const result = await postSnapshotOf({
      url: "https://ingest.example.test/cockpit/snapshot",
      token: OIDC_TOKEN,
      body: '{"plans":[]}',
      fetch,
    });

    const [url, init] = fetch.mock.calls[0]!;
    expect({
      result,
      url: String(url),
      method: init?.method,
      headers: init?.headers,
      body: init?.body,
    }).toEqual({
      result: { ok: true, status: 202 },
      url: "https://ingest.example.test/cockpit/snapshot",
      method: "POST",
      headers: {
        authorization: `Bearer ${OIDC_TOKEN}`,
        "content-type": "application/json",
      },
      body: '{"plans":[]}',
    });
  });

  it("refuses with the status and no token when the ingest route refuses the snapshot", async () => {
    const fetch = fetchAnswering(422, "invalid");

    const result = await postSnapshotOf({
      url: "https://ingest.example.test/cockpit/snapshot",
      token: OIDC_TOKEN,
      body: "{}",
      fetch,
    });

    expect({
      result,
      leaksToken: JSON.stringify(result).includes(OIDC_TOKEN),
    }).toEqual({
      result: {
        ok: false,
        problem:
          "Undercurrent refused the snapshot with status 422. Check the ingest route, then run the command again.",
      },
      leaksToken: false,
    });
  });

  it("refuses with the network error when the post cannot reach the ingest route", async () => {
    const fetch = vi.fn<Fetch>(async () => {
      throw new TypeError("fetch failed");
    });

    const result = await postSnapshotOf({
      url: "https://ingest.example.test/cockpit/snapshot",
      token: OIDC_TOKEN,
      body: "{}",
      fetch,
    });

    expect(result).toEqual({
      ok: false,
      problem:
        "Could not post the snapshot to Undercurrent: fetch failed. Check the network, then run the command again.",
    });
  });
});
