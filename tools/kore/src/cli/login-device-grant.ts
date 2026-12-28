export interface JsonReply {
  status: number;
  body: unknown;
}

export interface GrantHttp {
  get: (url: string) => Promise<JsonReply>;
  postForm: (url: string, form: Record<string, string>) => Promise<JsonReply>;
}

export interface GrantEndpoints {
  deviceAuthorization: string;
  token: string;
}

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export interface GrantedToken {
  accessToken: string;
  expiresIn: number;
}

export interface GrantClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface GrantClient {
  clientId: string;
  command: string;
}

export const loginClient: GrantClient = {
  clientId: "kore-cli",
  command: "kore login",
};

const deviceGrant = "urn:ietf:params:oauth:grant-type:device_code";
const slowDownStepSeconds = 5;

function fieldOf(body: unknown, name: string): string | undefined {
  const value = (body as Record<string, unknown> | null)?.[name];
  return typeof value === "string" ? value : undefined;
}

function numberOf(body: unknown, name: string, fallback: number): number {
  const value = (body as Record<string, unknown> | null)?.[name];
  return typeof value === "number" ? value : fallback;
}

function numberFieldOf(body: unknown, name: string): number | undefined {
  const value = (body as Record<string, unknown> | null)?.[name];
  return typeof value === "number" ? value : undefined;
}

function expiredError(userCode: string, client: GrantClient): Error {
  return new Error(
    `The code ${userCode} expired before anyone approved it. Run ${client.command} again to get a new code.`,
  );
}

function malformedDeviceError(
  url: string,
  field: string,
  client: GrantClient,
): Error {
  return new Error(
    `The device code response from ${url} names no ${field}. The identity provider sent a malformed device response. Check the device grant of the client ${client.clientId} in the realm, then run ${client.command} again.`,
  );
}

export async function discoverEndpoints(
  http: GrantHttp,
  issuer: string,
  client: GrantClient = loginClient,
): Promise<GrantEndpoints> {
  const url = `${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`;
  let reply: JsonReply;
  try {
    reply = await http.get(url);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not reach the discovery document at ${url}: ${cause}. Check the --issuer URL and the network, then run ${client.command} again.`,
    );
  }
  if (reply.status !== 200) {
    throw new Error(
      `The discovery document at ${url} answered with status ${reply.status}. Give --issuer the realm URL, which ends in /realms/<name>, then run ${client.command} again.`,
    );
  }
  const deviceAuthorization = fieldOf(
    reply.body,
    "device_authorization_endpoint",
  );
  if (deviceAuthorization === undefined) {
    throw new Error(
      `The discovery document at ${url} names no device_authorization_endpoint. Name a realm whose client ${client.clientId} allows the device grant, with --issuer.`,
    );
  }
  const token = fieldOf(reply.body, "token_endpoint");
  if (token === undefined) {
    throw new Error(
      `The discovery document at ${url} names no token_endpoint. Check the realm at --issuer, then run ${client.command} again.`,
    );
  }
  return { deviceAuthorization, token };
}

export async function requestDeviceCode(
  http: GrantHttp,
  endpoints: GrantEndpoints,
  client: GrantClient = loginClient,
): Promise<DeviceCode> {
  const url = endpoints.deviceAuthorization;
  const reply = await http.postForm(url, { client_id: client.clientId });
  if (reply.status !== 200) {
    throw new Error(
      `The identity provider refused the device code request with status ${reply.status}. Check that the client ${client.clientId} exists in the realm and allows the device grant.`,
    );
  }
  const deviceCode = fieldOf(reply.body, "device_code");
  if (deviceCode === undefined) {
    throw malformedDeviceError(url, "device_code", client);
  }
  const userCode = fieldOf(reply.body, "user_code");
  if (userCode === undefined) {
    throw malformedDeviceError(url, "user_code", client);
  }
  const expiresIn = numberFieldOf(reply.body, "expires_in");
  if (expiresIn === undefined) {
    throw malformedDeviceError(url, "expires_in", client);
  }
  return {
    deviceCode,
    userCode,
    verificationUri: fieldOf(reply.body, "verification_uri") ?? "",
    expiresIn,
    interval: numberOf(reply.body, "interval", 5),
  };
}

export async function pollForToken(
  http: GrantHttp,
  endpoints: GrantEndpoints,
  device: DeviceCode,
  clock: GrantClock,
  client: GrantClient = loginClient,
): Promise<GrantedToken> {
  const deadline = clock.now() + device.expiresIn * 1000;
  let waitSeconds = device.interval;
  for (;;) {
    await clock.sleep(waitSeconds * 1000);
    if (clock.now() >= deadline) {
      throw expiredError(device.userCode, client);
    }
    const reply = await http.postForm(endpoints.token, {
      grant_type: deviceGrant,
      device_code: device.deviceCode,
      client_id: client.clientId,
    });
    const accessToken = fieldOf(reply.body, "access_token");
    if (reply.status === 200 && accessToken !== undefined) {
      return {
        accessToken,
        expiresIn: numberOf(reply.body, "expires_in", 0),
      };
    }
    const error = fieldOf(reply.body, "error");
    if (error === "authorization_pending") {
      continue;
    }
    if (error === "slow_down") {
      waitSeconds += slowDownStepSeconds;
      continue;
    }
    if (error === "access_denied") {
      throw new Error(
        `The login for code ${device.userCode} was denied. Run ${client.command} again to get a new code.`,
      );
    }
    if (error === "expired_token") {
      throw expiredError(device.userCode, client);
    }
    throw new Error(
      `The token request failed with status ${reply.status} and error ${error ?? "none"}. Check the identity provider's log for the client ${client.clientId}.`,
    );
  }
}
