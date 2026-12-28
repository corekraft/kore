import { describe, expect, test, vi } from "vitest";
import type { CommandContext } from "./context.js";
import { consentStopCommand } from "./consent-stop.js";
import { parseArgs } from "./flags.js";
import type { JsonReply } from "./login-device-grant.js";
import type { TicketWorkDeps } from "./ticket-work.js";
import type {
  ServiceHttp,
  ServiceReply,
  ServiceTarget,
} from "./ticket-work-transport.js";

const issuer = "https://identity.example/realms/platform";
const token = ["stand", "in", "grant"].join("-");
const service = "https://agent-runtime.kore.example";

function issuerReply(url: string): JsonReply {
  if (url.endsWith("/.well-known/openid-configuration")) {
    return {
      status: 200,
      body: {
        device_authorization_endpoint: `${issuer}/device`,
        token_endpoint: `${issuer}/token`,
      },
    };
  }
  if (url.endsWith("/device")) {
    return {
      status: 200,
      body: {
        device_code: "device",
        user_code: "ABCD-EFGH",
        verification_uri: "https://identity.example/device",
        expires_in: 600,
        interval: 5,
      },
    };
  }
  return { status: 200, body: { access_token: token, expires_in: 300 } };
}

function fakeDeps(reply: ServiceReply = { status: 200, body: {} }) {
  const posted: Array<{ route: string; headers: Record<string, string> }> = [];
  const serviceHttp: ServiceHttp = {
    post: vi.fn(async (route, headers) => {
      posted.push({ route, headers });
      return reply;
    }),
  };
  const deps: TicketWorkDeps = {
    issuerHttp: {
      get: async (url) => issuerReply(url),
      postForm: async (url) => issuerReply(url),
    },
    openService: async (_target: ServiceTarget) => serviceHttp,
    now: () => 0,
    sleep: async () => {},
    announce: () => {},
  };
  return { deps, posted };
}

function contextOf(args: string[]): CommandContext {
  return {
    parsed: parseArgs(args),
    json: true,
  } as unknown as CommandContext;
}

const baseArgs = ["--service", service, "--ca", "ca.pem", "--issuer", issuer];

describe("kore consent-stop", () => {
  test("stops the consent with its number, with the token of the person", async () => {
    const { deps, posted } = fakeDeps();

    const code = await consentStopCommand(contextOf(["1", ...baseArgs]), deps);

    expect(code).toBe(0);
    expect(posted).toEqual([
      {
        route: "/api/v1/consents/1/stop",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${token}`,
        },
      },
    ]);
  });

  test("refuses a consent number that is not a positive whole number, and says how to run it", async () => {
    const { deps, posted } = fakeDeps();

    await expect(
      consentStopCommand(contextOf(["0", ...baseArgs]), deps),
    ).rejects.toThrow("kore consent-stop <number>");
    expect(posted).toEqual([]);
  });

  test("a refused stop throws with its code and the service's words, and prints no stopped state", async () => {
    const { deps } = fakeDeps({
      status: 403,
      body: {
        code: "CONSENT_REFUSED",
        message: "The consent 1 was stopped by its person already.",
      },
    });
    const written = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    try {
      await expect(
        consentStopCommand(contextOf(["1", ...baseArgs]), deps),
      ).rejects.toThrow("CONSENT_REFUSED");
      expect(written).not.toHaveBeenCalled();
    } finally {
      written.mockRestore();
    }
  });

  test("a sign-in that the identity provider refuses names kore consent-stop as the command to run again", async () => {
    const { deps } = fakeDeps();
    const refusing: TicketWorkDeps = {
      ...deps,
      issuerHttp: {
        get: async () => ({ status: 500, body: {} }),
        postForm: async () => ({ status: 500, body: {} }),
      },
    };

    const failure = await consentStopCommand(
      contextOf(["1", ...baseArgs]),
      refusing,
    ).catch((caught: unknown) => caught);

    expect(String(failure)).toContain("run kore consent-stop again");
    expect(String(failure)).not.toContain("kore ticket-work");
  });
});
