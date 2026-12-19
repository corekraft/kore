import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReturnOptions } from "../flag/index.js";
import { fakeContext } from "./command-support.js";
import {
  actionLineOf,
  returnRunnerOf,
  type FollowAction,
} from "./flag-app-follow-return.js";
import { recordStageEvent } from "./flag-app-stage-event.js";

vi.mock("./flag-app-stage-event.js", () => ({
  recordStageEvent: vi.fn(async () => 0),
}));

const SERVICE = "https://flags.example.test";
const TOKEN = ["service", "token", "fixture"].join("-");
const RETURN_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart/return`;
const REASON = "open return notice";
const TICKET = "https://github.com/corekraft/kore/issues/9001";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS: ReturnOptions = {
  app: "checkout",
  flag: "new-cart",
  reason: REASON,
  "base-revision": 7,
  "to-stage": 1,
  "stage-record-id": 12,
};

const SENT_BODY = {
  reason: REASON,
  base_revision: 7,
  to_stage: 1,
  stage_record_id: 12,
};

const RETURNED = {
  app: "checkout",
  flag: "new-cart",
  stage: 1,
  revision: 8,
  change_id: 31,
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function runnerRun(env: Record<string, string | undefined> = CONFIGURED) {
  const found = fakeContext();
  found.deps.env = env;
  return { found, run: returnRunnerOf(found.context) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("returnRunnerOf sends one return call and keeps the answer of the service off stdout", () => {
  it("sends one POST to the return route with the stage, base revision and stage record, returns 0 and prints nothing", async () => {
    const service = vi.fn(async () => answer(200, RETURNED));
    vi.stubGlobal("fetch", service);
    const { found, run } = runnerRun();
    expect(await run(OPTIONS)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      RETURN_URL,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
          "idempotency-key": expect.any(String),
        }),
        body: JSON.stringify(SENT_BODY),
      }),
    );
    expect(found.out()).toBe("");
    expect(found.err()).toBe("");
  });

  it("passes the answer of the service once to the stage event helper with a context that prints nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, RETURNED)),
    );
    const { found, run } = runnerRun();
    expect(await run(OPTIONS)).toBe(0);
    expect(recordStageEvent).toHaveBeenCalledTimes(1);
    expect(recordStageEvent).toHaveBeenCalledWith(
      expect.objectContaining({ deps: expect.anything() }),
      RETURNED,
    );
    const quiet = vi.mocked(recordStageEvent).mock.calls[0]?.[0];
    quiet?.deps.stdout("a line");
    expect(found.out()).toBe("");
  });

  it("returns the code of the stage event helper when the event is not written", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, RETURNED)),
    );
    vi.mocked(recordStageEvent).mockResolvedValueOnce(1);
    const { run } = runnerRun();
    expect(await run(OPTIONS)).toBe(1);
  });
});

describe("returnRunnerOf prints a refusal of the service with its code and a next step on stderr", () => {
  it("returns 1, names the code and the next step on stderr, prints nothing on stdout and records no event", async () => {
    const code = "RETURN_STAGE_MISMATCH";
    const message = "The flag is not at the stage that the return names.";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(409, { code, message, retry: false, detail: {} }),
      ),
    );
    const { found, run } = runnerRun();
    expect(await run(OPTIONS)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain(code);
    expect(found.err()).toContain(message);
    expect(found.err()).toContain("Next: change the call");
    expect(recordStageEvent).not.toHaveBeenCalled();
  });
});

describe("returnRunnerOf refuses before any request", () => {
  it("returns 1 and names KORE_FLAG_SERVICE_URL when the flag service address is not set", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const { found, run } = runnerRun({});
    expect(await run(OPTIONS)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(recordStageEvent).not.toHaveBeenCalled();
    expect(found.out()).toBe("");
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set.");
  });

  it("returns 1 and names the usage of harness flag app return when a stage is not a whole number", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const { found, run } = runnerRun();
    expect(await run({ ...OPTIONS, "to-stage": -1 })).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(recordStageEvent).not.toHaveBeenCalled();
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      "--to-stage must be a whole number, such as 7. Run `harness flag app return --app <app> --flag <flag> --reason <reason> --base-revision <revision> --to-stage <stage> [--stage-record-id <id>]`.\n",
    );
  });
});

describe("actionLineOf prints one JSON line for one action, with its keys in a fixed order", () => {
  it.each<[string, FollowAction, string]>([
    [
      "a returned flag",
      {
        kind: "return",
        flag: "new-cart",
        stage: 2,
        outcome: { status: "returned", overdue: false },
      },
      '{"action":"return","flag":"new-cart","stage":2,"result":"returned","overdue":false}\n',
    ],
    [
      "a returned flag that is overdue",
      {
        kind: "return",
        flag: "new-cart",
        stage: 2,
        outcome: { status: "returned", overdue: true },
      },
      '{"action":"return","flag":"new-cart","stage":2,"result":"returned","overdue":true}\n',
    ],
    [
      "a return that failed",
      {
        kind: "return",
        flag: "new-cart",
        stage: 2,
        outcome: { status: "return-failed", exitCode: 1, overdue: false },
      },
      '{"action":"return","flag":"new-cart","stage":2,"result":"return-failed","code":1,"overdue":false}\n',
    ],
    [
      "a would return line that is written",
      { kind: "would-return", flag: "new-cart", stage: 2, url: TICKET },
      `{"action":"would-return","flag":"new-cart","stage":2,"result":"written","url":"${TICKET}"}\n`,
    ],
    [
      "a would return line that stood already",
      { kind: "would-return", flag: "new-cart", stage: 2, url: undefined },
      '{"action":"would-return","flag":"new-cart","stage":2,"result":"present"}\n',
    ],
    [
      "a stage clock ticket that is opened",
      { kind: "stage-clock", flag: "new-cart", stage: 2, url: TICKET },
      `{"action":"stage-clock","flag":"new-cart","stage":2,"result":"opened","url":"${TICKET}"}\n`,
    ],
    [
      "a stage clock with no ticket opened",
      { kind: "stage-clock", flag: "new-cart", stage: 2, url: undefined },
      '{"action":"stage-clock","flag":"new-cart","stage":2,"result":"none"}\n',
    ],
  ])("gives the exact line for %s", (_name, action, line) => {
    expect(actionLineOf(action)).toBe(line);
  });
});
