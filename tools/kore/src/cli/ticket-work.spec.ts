import { afterEach, describe, expect, test, vi } from "vitest";
import type { CommandContext } from "./context.js";
import { parseArgs } from "./flags.js";
import type { JsonReply } from "./login-device-grant.js";
import {
  ticketWorkCloseCommand,
  ticketWorkCommand,
  type TicketWorkDeps,
} from "./ticket-work.js";
import type {
  ServiceHttp,
  ServiceReply,
  ServiceTarget,
} from "./ticket-work-transport.js";

const issuer = "https://identity.example/realms/platform";
const token = ["stand", "in", "grant"].join("-");
const service = "https://agent-runtime.kore.example";
const baseArgs = [
  "sbx-1",
  "1234",
  "--service",
  service,
  "--ca",
  "ca.pem",
  "--issuer",
  issuer,
];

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

function fakeDeps(
  reply: ServiceReply = {
    status: 200,
    body: { ticket: 1234, state: "working", code: null, digest: null },
  },
) {
  const forms: Array<{ url: string; form: Record<string, string> }> = [];
  const posted: Array<{ route: string; headers: Record<string, string> }> = [];
  const opened: ServiceTarget[] = [];
  const announced: string[] = [];
  const serviceHttp: ServiceHttp = {
    post: vi.fn(async (route, headers) => {
      posted.push({ route, headers });
      return reply;
    }),
  };
  const deps: TicketWorkDeps = {
    issuerHttp: {
      get: async (url) => issuerReply(url),
      postForm: async (url, form) => {
        forms.push({ url, form });
        return issuerReply(url);
      },
    },
    openService: async (target) => {
      opened.push(target);
      return serviceHttp;
    },
    now: () => 0,
    sleep: async () => {},
    announce: (line) => {
      announced.push(line);
    },
  };
  return { deps, forms, posted, opened, announced };
}

function context(args: string[]): CommandContext {
  return {
    command: "ticket-work",
    action: undefined,
    parsed: parseArgs(args),
    repository: {} as CommandContext["repository"],
    environmentName: "local",
    runner: {} as CommandContext["runner"],
    json: false,
    mutate: async () => 0,
  } as CommandContext;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("kore ticket-work arguments", () => {
  test("refuses a call with no sandbox id, and names the usage", async () => {
    await expect(
      ticketWorkCommand(context(["--service", service]), fakeDeps().deps),
    ).rejects.toThrow("kore ticket-work <sandbox id> <ticket number>");
  });

  test.each([["12a"], ["0"], ["1.5"]])(
    "refuses the ticket %s, which is not a positive whole number",
    async (ticket) => {
      const args = [
        "sbx-1",
        ticket,
        "--service",
        service,
        "--ca",
        "ca.pem",
        "--issuer",
        issuer,
      ];
      await expect(
        ticketWorkCommand(context(args), fakeDeps().deps),
      ).rejects.toThrow("positive whole number, such as 1234");
    },
  );

  test.each([
    ["--service", "--service <url>"],
    ["--ca", "--ca <pem file>"],
    ["--issuer", "--issuer <url>"],
  ])("refuses a call with no %s, and names the flag", async (flag, named) => {
    const args = baseArgs.filter(
      (_, index) => baseArgs[index - 1] !== flag && baseArgs[index] !== flag,
    );
    await expect(
      ticketWorkCommand(context(args), fakeDeps().deps),
    ).rejects.toThrow(named);
  });
});

describe("kore ticket-work call", () => {
  test("signs in with the client kore-terminal and posts the ticket with the token it got", async () => {
    const { deps, forms, posted } = fakeDeps({
      status: 200,
      body: { ticket: 1234, state: "working", code: null, digest: null },
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await ticketWorkCommand(context(baseArgs), deps)).toBe(0);
    expect(forms.find((form) => form.url.endsWith("/device"))?.form).toEqual({
      client_id: "kore-terminal",
    });
    expect(posted).toEqual([
      {
        route: "/api/v1/agent-sandboxes/sbx-1/work",
        headers: expect.objectContaining({ authorization: `Bearer ${token}` }),
      },
    ]);
  });

  test("prints the state and the next step of its code, and never a token", async () => {
    const { deps, announced } = fakeDeps({
      status: 200,
      body: { ticket: 1234, state: "failed", code: "WORK_LOST", digest: null },
    });
    const printed: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      printed.push(String(line));
    });
    await ticketWorkCommand(context(baseArgs), deps);
    expect(printed).toEqual(
      expect.arrayContaining(["state: failed", "code: WORK_LOST"]),
    );
    expect(printed.join("\n")).toContain("was lost");
    expect([...printed, ...announced].join("\n")).not.toContain(token);
  });

  test("addresses the port-forward at 127.0.0.1:8443 unless --address names another", async () => {
    const { deps, opened } = fakeDeps();
    vi.spyOn(console, "log").mockImplementation(() => {});
    await ticketWorkCommand(
      context([...baseArgs, "--address", "10.0.0.5:9443"]),
      deps,
    );
    await ticketWorkCommand(context(baseArgs), deps);
    expect(opened.map((target) => target.address)).toEqual([
      "10.0.0.5:9443",
      "127.0.0.1:8443",
    ]);
    expect(opened[1]).toMatchObject({ service, ca: "ca.pem" });
  });

  test("refuses an answer that is not 200, and names the next step of its code", async () => {
    const { deps } = fakeDeps({ status: 409, body: { code: "WORK_BUSY" } });
    await expect(ticketWorkCommand(context(baseArgs), deps)).rejects.toThrow(
      "The service answered 409 WORK_BUSY. The agent sandbox does not take this ticket. Do what the message of the service says.",
    );
  });
});

describe("kore ticket-work path of a refused result", () => {
  test("prints the path that a refused result changed, so the person sees which file the rule refused", async () => {
    const { deps } = fakeDeps({
      status: 200,
      body: {
        ticket: 1234,
        state: "refused",
        code: "RESULT_PATH",
        digest: null,
        path: "apps/web/src/x.kt",
      },
    });
    const printed: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      printed.push(String(line));
    });
    await ticketWorkCommand(context(baseArgs), deps);
    expect(printed).toContain("path: apps/web/src/x.kt");
  });
});

describe("kore ticket-work-close call", () => {
  test("posts the close of the ticket to the route work/close of the agent sandbox, with the token of the sign-in", async () => {
    const { deps, posted } = fakeDeps({
      status: 200,
      body: { ticket: 1234, state: "failed", code: "WORK_EMPTY", digest: null },
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await ticketWorkCloseCommand(context(baseArgs), deps)).toBe(0);
    expect(posted).toEqual([
      {
        route: "/api/v1/agent-sandboxes/sbx-1/work/close",
        headers: expect.objectContaining({ authorization: `Bearer ${token}` }),
      },
    ]);
  });

  test("prints that the closed ticket leaves the sandbox free for a new ticket number, and no new sandbox", async () => {
    const { deps } = fakeDeps({
      status: 200,
      body: { ticket: 1234, state: "failed", code: "WORK_EMPTY", digest: null },
    });
    const printed: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      printed.push(String(line));
    });
    await ticketWorkCloseCommand(context(baseArgs), deps);
    expect(printed).toEqual([
      "ticket: 1234",
      "state: failed",
      "code: WORK_EMPTY",
      "digest: null",
      "next: The ticket is closed, so the same agent sandbox takes a new ticket number. Run kore ticket-work <sandbox id> <new ticket number> to send the next ticket.",
    ]);
  });

  test("refuses a close that the service answers WORK_TAKEN, and says that no close is needed and the next ticket goes on", async () => {
    const { deps } = fakeDeps({ status: 409, body: { code: "WORK_TAKEN" } });
    await expect(
      ticketWorkCloseCommand(context(baseArgs), deps),
    ).rejects.toThrow(
      "The service answered 409 WORK_TAKEN. The result of this ticket was already taken, so the ticket needs no close. Run kore ticket-work <sandbox id> <new ticket number> to send the next ticket.",
    );
  });

  test("refuses a give that the service answers WORK_TAKEN, with the step for a new ticket number", async () => {
    const { deps } = fakeDeps({ status: 409, body: { code: "WORK_TAKEN" } });
    await expect(ticketWorkCommand(context(baseArgs), deps)).rejects.toThrow(
      "The service answered 409 WORK_TAKEN. The result of this ticket was already taken in the agent sandbox. Run the command with a new ticket number.",
    );
  });

  test("refuses a close that the service answers WORK_RUNS, and names the next step", async () => {
    const { deps } = fakeDeps({ status: 409, body: { code: "WORK_RUNS" } });
    await expect(
      ticketWorkCloseCommand(context(baseArgs), deps),
    ).rejects.toThrow("The ticket still runs, so the service closes nothing.");
  });

  test("names kore ticket-work-close in its usage when the sandbox id is missing", async () => {
    await expect(
      ticketWorkCloseCommand(context(["--service", service]), fakeDeps().deps),
    ).rejects.toThrow("kore ticket-work-close <sandbox id> <ticket number>");
  });
});
