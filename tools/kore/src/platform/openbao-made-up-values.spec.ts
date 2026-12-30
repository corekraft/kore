import { describe, expect, test, vi } from "vitest";
import {
  madeUpWrites,
  writeMadeUpValues,
  type OpenBaoAnswer,
  type OpenBaoPost,
} from "./openbao-made-up-values.js";

const jwt = ["made", "up", "service-account-token"].join(".");
const clientToken = ["made", "up", "client-token"].join("-");
const acmePath = "secret/data/kore-workers/acme/made-up-payments";
const globexPath = "secret/data/kore-workers/globex/made-up-payments";

function answer(status: number, body: unknown = {}): OpenBaoAnswer {
  return { status, body };
}

function loginAnswer(): OpenBaoAnswer {
  return answer(200, { auth: { client_token: clientToken } });
}

function createOnlyServer(): OpenBaoPost {
  const written = new Set<string>();
  return vi.fn(async (path: string, _body: unknown, token?: string) => {
    if (token === undefined) {
      return loginAnswer();
    }
    if (written.has(path)) {
      return answer(400, { errors: ["check-and-set parameter did not match"] });
    }
    written.add(path);
    return answer(204);
  });
}

function writesOf(post: OpenBaoPost): unknown[][] {
  return vi
    .mocked(post)
    .mock.calls.filter(([, , token]) => token !== undefined);
}

describe("writeMadeUpValues writes", () => {
  test("writes the acme and the globex value once each, to their made-up paths, with create only", async () => {
    const post = createOnlyServer();

    await writeMadeUpValues({ post, print: vi.fn() }, jwt);

    expect(writesOf(post)).toEqual([
      [
        acmePath,
        { options: { cas: 0 }, data: { value: "made-up-acme-value" } },
        clientToken,
      ],
      [
        globexPath,
        { options: { cas: 0 }, data: { value: "made-up-globex-value" } },
        clientToken,
      ],
    ]);
  });

  test("sends only the two logins and the two writes, so it reads no value back", async () => {
    const post = createOnlyServer();

    await writeMadeUpValues({ post, print: vi.fn() }, jwt);

    expect(vi.mocked(post).mock.calls.map(([path]) => path)).toEqual([
      "auth/kubernetes/login",
      acmePath,
      "auth/kubernetes/login",
      globexPath,
    ]);
  });
});

describe("writeMadeUpValues refusals", () => {
  test("refuses a value that does not start with made-up-, and sends nothing to OpenBao", async () => {
    const post = vi.fn(async () => loginAnswer());
    const writes = [
      { suborg: "acme", value: "made-up-acme-value" },
      { suborg: "globex", value: "payments-globex-value" },
    ];

    await expect(
      writeMadeUpValues({ post, print: vi.fn() }, jwt, writes),
    ).rejects.toThrow(
      /does not start with made-up-.*Nothing is sent to OpenBao/,
    );
    expect(post).not.toHaveBeenCalled();
  });

  test("names the path of the refused value, and never repeats the value", async () => {
    const leaked = "payments-globex-value";
    const post = vi.fn(async () => loginAnswer());

    const error = await writeMadeUpValues({ post, print: vi.fn() }, jwt, [
      { suborg: "globex", value: leaked },
    ]).catch((caught: unknown) => caught);

    expect(String(error)).toContain("kore-workers/globex/made-up-payments");
    expect(String(error)).not.toContain(leaked);
  });

  test("refuses a second write to a path that already holds a value, and does not retry it", async () => {
    const post = createOnlyServer();
    await writeMadeUpValues({ post, print: vi.fn() }, jwt);

    const second = await writeMadeUpValues({ post, print: vi.fn() }, jwt);

    expect(second.map((outcome) => outcome.outcome)).toEqual([
      expect.stringMatching(/^refused: status 400/),
      expect.stringMatching(/^refused: status 400/),
    ]);
    expect(writesOf(post)).toHaveLength(4);
  });
});

function memoryWritten(paths: string[] = []) {
  const stored = new Set(paths);
  return {
    has: vi.fn((path: string) => stored.has(path)),
    mark: vi.fn(async (path: string) => {
      stored.add(path);
    }),
  };
}

describe("writeMadeUpValues: the paths the record shows", () => {
  test("skips a path the record shows as written, with no login and no write for it, and writes the other", async () => {
    const post = createOnlyServer();
    const written = memoryWritten(["kore-workers/acme/made-up-payments"]);

    const outcomes = await writeMadeUpValues(
      { post, print: vi.fn(), written },
      jwt,
    );

    expect(outcomes.map((outcome) => outcome.outcome)).toEqual([
      expect.stringMatching(/^already written: /),
      "written",
    ]);
    expect(vi.mocked(post).mock.calls.map(([path]) => path)).toEqual([
      "auth/kubernetes/login",
      globexPath,
    ]);
  });

  test("marks each path as written right after its write succeeds", async () => {
    const post = createOnlyServer();
    const written = memoryWritten();

    await writeMadeUpValues({ post, print: vi.fn(), written }, jwt);

    expect(written.mark.mock.calls).toEqual([
      ["kore-workers/acme/made-up-payments"],
      ["kore-workers/globex/made-up-payments"],
    ]);
  });

  test("on a 403 for a path the record does not show, says the store holds a value the chain did not write, and marks nothing", async () => {
    const post = vi.fn(async (_path: string, _body: unknown, token?: string) =>
      token === undefined
        ? loginAnswer()
        : answer(403, { errors: ["permission denied"] }),
    );
    const written = memoryWritten();

    const outcomes = await writeMadeUpValues(
      { post, print: vi.fn(), written },
      jwt,
    );

    expect(outcomes[0]?.outcome).toMatch(/^refused: status 403/);
    expect(outcomes[0]?.outcome).toContain(
      "This store holds a value that the chain did not write. The way back does not remove it. Ask the lead.",
    );
    expect(written.mark).not.toHaveBeenCalled();
  });

  test("refuses a 400 on a path the record does not show, as well", async () => {
    const post = createOnlyServer();
    await writeMadeUpValues({ post, print: vi.fn() }, jwt);

    const outcomes = await writeMadeUpValues(
      { post, print: vi.fn(), written: memoryWritten() },
      jwt,
    );

    expect(outcomes.map((outcome) => outcome.outcome)).toEqual([
      expect.stringMatching(/^refused: status 400/),
      expect.stringMatching(/^refused: status 400/),
    ]);
  });
});

describe("writeMadeUpValues output", () => {
  test("prints each path and its outcome, and no token and no value", async () => {
    const post = createOnlyServer();
    const print = vi.fn();

    await writeMadeUpValues({ post, print }, jwt);

    const printed = print.mock.calls.map(([line]) => String(line)).join("\n");
    expect(printed).toContain("kore-workers/acme/made-up-payments: written");
    expect(printed).toContain("kore-workers/globex/made-up-payments: written");
    expect(printed).not.toContain(jwt);
    expect(printed).not.toContain(clientToken);
    for (const write of madeUpWrites) {
      expect(printed).not.toContain(write.value);
    }
  });

  test("names the login as refused, and writes nothing, when OpenBao refuses the login", async () => {
    const post = vi.fn(async () =>
      answer(403, { errors: ["permission denied"] }),
    );

    const outcomes = await writeMadeUpValues({ post, print: vi.fn() }, jwt);

    expect(outcomes.map((outcome) => outcome.outcome)).toEqual([
      expect.stringMatching(
        /^refused: the login as made-up-payments returned status 403/,
      ),
      expect.stringMatching(
        /^refused: the login as made-up-payments returned status 403/,
      ),
    ]);
    expect(writesOf(post)).toHaveLength(0);
  });
});
