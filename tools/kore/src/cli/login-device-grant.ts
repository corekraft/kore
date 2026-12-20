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

const clientId = "kore-cli";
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

function expiredError(userCode: string): Error {
  return new Error(
    `The code ${userCode} expired before anyone approved it. Run kore login again to get a new code.`,
  );
}

export async function discoverEndpoints(
  http: GrantHttp,
  issuer: string,
): Promise<GrantEndpoints> {
  const reply = await http.get(
    `${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`,
  );
  const deviceAuthorization = fieldOf(
    reply.body,
    "device_authorization_endpoint",
  );
  const token = fieldOf(reply.body, "token_endpoint");
  if (reply.status !== 200 || deviceAuthorization === undefined || !token) {
    throw new Error(
      `The identity provider at ${issuer} names no device_authorization_endpoint. Name a realm whose client kore-cli allows the device grant, with --issuer.`,
    );
  }
  return { deviceAuthorization, token };
}

export async function requestDeviceCode(
  http: GrantHttp,
  endpoints: GrantEndpoints,
): Promise<DeviceCode> {
  const reply = await http.postForm(endpoints.deviceAuthorization, {
    client_id: clientId,
  });
  const deviceCode = fieldOf(reply.body, "device_code");
  const userCode = fieldOf(reply.body, "user_code");
  if (reply.status !== 200 || deviceCode === undefined || !userCode) {
    throw new Error(
      `The identity provider refused the device code request with status ${reply.status}. Check that the client kore-cli exists in the realm and allows the device grant.`,
    );
  }
  return {
    deviceCode,
    userCode,
    verificationUri: fieldOf(reply.body, "verification_uri") ?? "",
    expiresIn: numberOf(reply.body, "expires_in", 0),
    interval: numberOf(reply.body, "interval", 5),
  };
}

export async function pollForToken(
  http: GrantHttp,
  endpoints: GrantEndpoints,
  device: DeviceCode,
  clock: GrantClock,
): Promise<GrantedToken> {
  const deadline = clock.now() + device.expiresIn * 1000;
  let waitSeconds = device.interval;
  for (;;) {
    await clock.sleep(waitSeconds * 1000);
    if (clock.now() >= deadline) {
      throw expiredError(device.userCode);
    }
    const reply = await http.postForm(endpoints.token, {
      grant_type: deviceGrant,
      device_code: device.deviceCode,
      client_id: clientId,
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
        `The login for code ${device.userCode} was denied. Run kore login again to get a new code.`,
      );
    }
    if (error === "expired_token") {
      throw expiredError(device.userCode);
    }
    throw new Error(
      `The token request failed with status ${reply.status} and error ${error ?? "none"}. Check the identity provider's log for the client kore-cli.`,
    );
  }
}
