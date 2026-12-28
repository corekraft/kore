import { expect, test, vi } from "vitest";
import {
  discoverEndpoints,
  pollForToken,
  requestDeviceCode,
  type DeviceCode,
  type GrantClient,
  type GrantEndpoints,
  type GrantHttp,
  type JsonReply,
} from "./login-device-grant.js";

const terminal: GrantClient = {
  clientId: "kore-terminal",
  command: "kore ticket-work",
};
const issuer = "https://identity.example/realms/platform";
const endpoints: GrantEndpoints = {
  deviceAuthorization: `${issuer}/device`,
  token: `${issuer}/token`,
};
const device: DeviceCode = {
  deviceCode: "device-code",
  userCode: "ABCD-EFGH",
  verificationUri: "https://identity.example/device",
  expiresIn: 600,
  interval: 5,
};
const clock = { now: () => 0, sleep: async () => {} };

function httpReplying(reply: JsonReply) {
  const forms: Array<Record<string, string>> = [];
  const http: GrantHttp = {
    get: vi.fn(async () => reply),
    postForm: vi.fn(async (_url, form) => {
      forms.push(form);
      return reply;
    }),
  };
  return { http, forms };
}

test("discovery names the command of its caller when the realm refuses", async () => {
  const { http } = httpReplying({ status: 404, body: {} });
  await expect(discoverEndpoints(http, issuer, terminal)).rejects.toThrow(
    "then run kore ticket-work again.",
  );
});

test("the device request asks with the client of its caller and names that client when refused", async () => {
  const granted = httpReplying({
    status: 200,
    body: { device_code: "d", user_code: "u", expires_in: 600 },
  });
  await requestDeviceCode(granted.http, endpoints, terminal);
  expect(granted.forms[0]).toEqual({ client_id: "kore-terminal" });

  const refused = httpReplying({ status: 400, body: {} });
  await expect(
    requestDeviceCode(refused.http, endpoints, terminal),
  ).rejects.toThrow("Check that the client kore-terminal exists in the realm");
});

test("the token poll sends the client of its caller and names the command when the sign-in is denied", async () => {
  const { http, forms } = httpReplying({
    status: 400,
    body: { error: "access_denied" },
  });
  await expect(
    pollForToken(http, endpoints, device, clock, terminal),
  ).rejects.toThrow(
    "was denied. Run kore ticket-work again to get a new code.",
  );
  expect(forms[0]?.client_id).toBe("kore-terminal");
});
