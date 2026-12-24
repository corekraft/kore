import { expect, test, vi } from "vitest";
import { memoryStore, type AttachmentRecord } from "../kore-api/index.js";
import type { Repository } from "../config/index.js";
import type { CommandContext } from "./context.js";
import {
  loginCommand,
  serviceCommand,
  type LoginDeps,
} from "./commands-product.js";
import { parseArgs } from "./flags.js";
import type { GrantHttp, JsonReply } from "./login-device-grant.js";

const base: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "local",
  product: "flags",
  state: "attached",
  withdrawWanted: false,
};

function serviceContext(
  features: Record<string, boolean>,
  positional: string[],
): CommandContext {
  return {
    command: "service",
    action: "status",
    parsed: { positional, flags: new Map() },
    repository: { environment: { name: "local", features } },
    environmentName: "local",
  } as unknown as CommandContext;
}

async function runCapturingStdout(
  run: () => Promise<number>,
): Promise<{ code: number; text: string }> {
  const write = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  try {
    const code = await run();
    return {
      code,
      text: write.mock.calls.map((call) => String(call[0])).join(""),
    };
  } finally {
    write.mockRestore();
  }
}

test("kore service status prints that attachment is off and exits 0 while kore-api-attachment is off", async () => {
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(serviceContext({}, ["orders"]), memoryStore()),
  );
  expect(code).toBe(0);
  expect(text).toContain("Attachment is off");
  expect(text).toContain("kore-api-attachment");
});

test("kore service status prints the attachment rows of the named service as JSON while kore-api-attachment is on", async () => {
  const store = memoryStore();
  await store.put(base);
  await store.put({ ...base, member: "billing", state: "failed" });
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(
      serviceContext({ "kore-api-attachment": true }, ["orders"]),
      store,
    ),
  );
  expect(code).toBe(0);
  expect(JSON.parse(text)).toEqual([
    { product: "flags", environment: "local", state: "attached", domain: null },
  ]);
});

test("kore service status waits for the rows of the async store before it reads them", async () => {
  const records = [{ ...base, state: "attached" as const }];
  const store = {
    get: async () => undefined,
    put: async () => undefined,
    list: async () => records,
  };
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(
      serviceContext({ "kore-api-attachment": true }, ["orders"]),
      store,
    ),
  );
  expect(code).toBe(0);
  expect(JSON.parse(text)).toEqual([
    { product: "flags", environment: "local", state: "attached", domain: null },
  ]);
});

test("kore service status says no persistent store is wired and exits 1 with the flag on and an empty store", async () => {
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(
      serviceContext({ "kore-api-attachment": true }, ["orders"]),
      memoryStore(),
    ),
  );
  expect(code).toBe(1);
  expect(text).toContain("orders");
  expect(text).toContain("no persistent attachment store is wired");
});

test("kore service status refuses a call with no service name and names the usage", async () => {
  const error = await serviceCommand(
    serviceContext({ "kore-api-attachment": true }, []),
    memoryStore(),
  ).catch((caught: unknown) => caught);
  expect(String(error)).toContain("kore service status <name>");
});

const STUB_TOKEN = ["stub", "token", "value"].join("-");
const issuer = "https://identity.example/realms/kore";
const verificationUri = `${issuer}/device`;

function stubIdentityProvider(approveOnPoll: number): GrantHttp {
  let polls = 0;
  return {
    get: async (): Promise<JsonReply> => ({
      status: 200,
      body: {
        device_authorization_endpoint: `${issuer}/auth/device`,
        token_endpoint: `${issuer}/token`,
      },
    }),
    postForm: async (url: string): Promise<JsonReply> => {
      if (url.endsWith("/auth/device")) {
        return {
          status: 200,
          body: {
            device_code: "device-code-stub",
            user_code: "ABCD-EFGH",
            verification_uri: verificationUri,
            expires_in: 60,
            interval: 5,
          },
        };
      }
      polls += 1;
      return polls < approveOnPoll
        ? { status: 400, body: { error: "authorization_pending" } }
        : {
            status: 200,
            body: { access_token: STUB_TOKEN, expires_in: 300 },
          };
    },
  };
}

function loginDeps(http: GrantHttp): LoginDeps & { announced: string[] } {
  let ms = 0;
  const announced: string[] = [];
  return {
    http,
    announced,
    now: () => ms,
    sleep: async (wait: number) => {
      ms += wait;
    },
    announce: (line: string) => {
      announced.push(line);
    },
  };
}

function loginContext(
  features: Record<string, boolean>,
  args: string[],
): CommandContext {
  const repository = {
    environment: { name: "local", features },
  } as Repository;
  return {
    command: "login",
    action: undefined,
    parsed: parseArgs(args),
    repository,
    environmentName: "local",
    runner: {} as CommandContext["runner"],
    json: false,
    mutate: async () => 0,
  } as CommandContext;
}

test("kore login refuses with a message that names the flag while kore-login is off", async () => {
  await expect(
    loginCommand(
      loginContext({ "kore-login": false }, ["--issuer", issuer]),
      loginDeps(stubIdentityProvider(1)),
    ),
  ).rejects.toThrow(
    'kore login is off in environment local: the feature "kore-login" is off in its overlay. The flag is turned on only after its activation; see infra/catalog/flags.yaml.',
  );
});

test("kore login refuses a call with the flag on and no --issuer, and names the realm URL it needs", async () => {
  await expect(
    loginCommand(
      loginContext({ "kore-login": true }, []),
      loginDeps(stubIdentityProvider(1)),
    ),
  ).rejects.toThrow(
    "kore login needs --issuer <url>: name the identity provider's realm URL, such as https://identity.example/realms/kore.",
  );
});

test("kore login prints the code and the address, then reports the approval without the token", async () => {
  const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const deps = loginDeps(stubIdentityProvider(2));
  const code = await loginCommand(
    loginContext({ "kore-login": true }, ["--issuer", issuer]),
    deps,
  );
  expect(code).toBe(0);
  expect(deps.announced).toEqual([
    `Open ${verificationUri} and enter the code ABCD-EFGH. The code expires in 60 seconds.`,
  ]);
  expect(stdout.mock.calls.flat()).toEqual([
    "login: approved",
    "tokenExpiresIn: 300",
  ]);
  expect(JSON.stringify(stdout.mock.calls)).not.toContain(STUB_TOKEN);
  stdout.mockRestore();
});

test("kore login refuses a code that nobody approves before it expires, naming the code", async () => {
  await expect(
    loginCommand(
      loginContext({ "kore-login": true }, ["--issuer", issuer]),
      loginDeps(stubIdentityProvider(Number.POSITIVE_INFINITY)),
    ),
  ).rejects.toThrow(
    "The code ABCD-EFGH expired before anyone approved it. Run kore login again to get a new code.",
  );
});
