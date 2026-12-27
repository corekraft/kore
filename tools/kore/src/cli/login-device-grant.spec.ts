import { describe, expect, test, vi } from "vitest";
import {
  discoverEndpoints,
  pollForToken,
  requestDeviceCode,
  type GrantHttp,
  type JsonReply,
} from "./login-device-grant.js";

const issuer = "https://identity.example/realms/kore";
const discoveryUrl = `${issuer}/.well-known/openid-configuration`;
const endpoints = {
  deviceAuthorization: `${issuer}/protocol/openid-connect/auth/device`,
  token: `${issuer}/protocol/openid-connect/token`,
};
const device = {
  deviceCode: "device-secret-code",
  userCode: "ABCD-EFGH",
  verificationUri: `${issuer}/device`,
  expiresIn: 60,
  interval: 5,
};

function http(
  replies: JsonReply[],
): GrantHttp & { posts: Record<string, string>[] } {
  const posts: Record<string, string>[] = [];
  return {
    posts,
    get: vi.fn(async () => replies.shift() as JsonReply),
    postForm: vi.fn(async (_url: string, form: Record<string, string>) => {
      posts.push(form);
      return replies.shift() as JsonReply;
    }),
  };
}

function clock(): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let ms = 0;
  return {
    now: () => ms,
    sleep: async (wait: number) => {
      ms += wait;
    },
  };
}

describe("discoverEndpoints", () => {
  test("reads the device and token endpoints from the issuer's discovery document", async () => {
    const provider = http([
      {
        status: 200,
        body: {
          device_authorization_endpoint: endpoints.deviceAuthorization,
          token_endpoint: endpoints.token,
        },
      },
    ]);
    expect(await discoverEndpoints(provider, issuer)).toEqual(endpoints);
    expect(provider.get).toHaveBeenCalledWith(
      `${issuer}/.well-known/openid-configuration`,
    );
  });

  test("refuses an issuer whose discovery names no device endpoint, naming the document and the fix", async () => {
    const provider = http([{ status: 200, body: { token_endpoint: "x" } }]);
    await expect(discoverEndpoints(provider, issuer)).rejects.toThrow(
      `The discovery document at ${discoveryUrl} names no device_authorization_endpoint. Name a realm whose client kore-cli allows the device grant, with --issuer.`,
    );
  });

  test("refuses a discovery document that names no token endpoint, naming the field and the next step", async () => {
    const provider = http([
      { status: 200, body: { device_authorization_endpoint: "x" } },
    ]);
    await expect(discoverEndpoints(provider, issuer)).rejects.toThrow(
      `The discovery document at ${discoveryUrl} names no token_endpoint. Check the realm at --issuer, then run kore login again.`,
    );
  });

  test("refuses an issuer that cannot be reached, naming the URL it tried and the network check", async () => {
    const provider: GrantHttp = {
      get: async () => {
        throw new Error("connect ECONNREFUSED");
      },
      postForm: async () => {
        throw new Error("not reached");
      },
    };
    await expect(discoverEndpoints(provider, issuer)).rejects.toThrow(
      `Could not reach the discovery document at ${discoveryUrl}: connect ECONNREFUSED. Check the --issuer URL and the network, then run kore login again.`,
    );
  });

  test("refuses a discovery document that answers with a status other than 200, naming the status and the realm URL", async () => {
    const provider = http([{ status: 404, body: null }]);
    await expect(discoverEndpoints(provider, issuer)).rejects.toThrow(
      `The discovery document at ${discoveryUrl} answered with status 404. Give --issuer the realm URL, which ends in /realms/<name>, then run kore login again.`,
    );
  });
});

describe("requestDeviceCode", () => {
  test("asks for a device code as the public client kore-cli, with no secret", async () => {
    const provider = http([
      {
        status: 200,
        body: {
          device_code: device.deviceCode,
          user_code: device.userCode,
          verification_uri: device.verificationUri,
          expires_in: device.expiresIn,
          interval: device.interval,
        },
      },
    ]);
    expect(await requestDeviceCode(provider, endpoints)).toEqual(device);
    expect(provider.posts).toEqual([{ client_id: "kore-cli" }]);
  });

  test("refuses a refused device request, naming the client to check", async () => {
    const provider = http([{ status: 401, body: { error: "unauthorized" } }]);
    await expect(requestDeviceCode(provider, endpoints)).rejects.toThrow(
      "The identity provider refused the device code request with status 401. Check that the client kore-cli exists in the realm and allows the device grant.",
    );
  });

  test("refuses a device response with no expires_in, naming the field and the next step", async () => {
    const provider = http([
      {
        status: 200,
        body: { device_code: device.deviceCode, user_code: device.userCode },
      },
    ]);
    await expect(requestDeviceCode(provider, endpoints)).rejects.toThrow(
      `The device code response from ${endpoints.deviceAuthorization} names no expires_in. The identity provider sent a malformed device response. Check the device grant of the client kore-cli in the realm, then run kore login again.`,
    );
  });

  test("refuses a device response with no user_code, naming the field and the next step", async () => {
    const provider = http([
      {
        status: 200,
        body: { device_code: device.deviceCode, expires_in: device.expiresIn },
      },
    ]);
    await expect(requestDeviceCode(provider, endpoints)).rejects.toThrow(
      `The device code response from ${endpoints.deviceAuthorization} names no user_code. The identity provider sent a malformed device response. Check the device grant of the client kore-cli in the realm, then run kore login again.`,
    );
  });
});

describe("pollForToken", () => {
  test("returns the token once the person approves the code", async () => {
    const provider = http([
      { status: 400, body: { error: "authorization_pending" } },
      { status: 400, body: { error: "authorization_pending" } },
      { status: 200, body: { access_token: "stub-token", expires_in: 300 } },
    ]);
    expect(await pollForToken(provider, endpoints, device, clock())).toEqual({
      accessToken: "stub-token",
      expiresIn: 300,
    });
    expect(provider.posts[0]).toEqual({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: device.deviceCode,
      client_id: "kore-cli",
    });
  });

  test("waits five seconds longer after slow_down", async () => {
    const waits: number[] = [];
    const provider = http([
      { status: 400, body: { error: "slow_down" } },
      { status: 200, body: { access_token: "stub-token", expires_in: 300 } },
    ]);
    await pollForToken(provider, endpoints, device, {
      now: () => 0,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(waits).toEqual([5000, 10000]);
  });

  test("refuses a code the person denied, naming the code to start again", async () => {
    const provider = http([{ status: 400, body: { error: "access_denied" } }]);
    await expect(
      pollForToken(provider, endpoints, device, clock()),
    ).rejects.toThrow(
      "The login for code ABCD-EFGH was denied. Run kore login again to get a new code.",
    );
  });

  test("refuses a code that expires while the provider still says pending", async () => {
    const provider = http(
      Array.from({ length: 20 }, () => ({
        status: 400,
        body: { error: "authorization_pending" },
      })),
    );
    await expect(
      pollForToken(provider, endpoints, { ...device, expiresIn: 10 }, clock()),
    ).rejects.toThrow(
      "The code ABCD-EFGH expired before anyone approved it. Run kore login again to get a new code.",
    );
  });

  test("refuses a code the provider reports as expired, naming the code", async () => {
    const provider = http([{ status: 400, body: { error: "expired_token" } }]);
    await expect(
      pollForToken(provider, endpoints, device, clock()),
    ).rejects.toThrow(
      "The code ABCD-EFGH expired before anyone approved it. Run kore login again to get a new code.",
    );
  });

  test("names an error the token endpoint does not expect, with its status", async () => {
    const provider = http([{ status: 500, body: { error: "server_error" } }]);
    await expect(
      pollForToken(provider, endpoints, device, clock()),
    ).rejects.toThrow(
      "The token request failed with status 500 and error server_error. Check the identity provider's log for the client kore-cli.",
    );
  });
});
