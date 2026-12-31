import { describe, expect, test, vi } from "vitest";
import {
  ChainActions,
  wrongExpectedName,
  type StepResult,
} from "./openbao-local-chain-actions.js";
import {
  runChain,
  type ChainRecord,
  type ChainRunOptions,
} from "./openbao-local-chain-run.js";
import {
  chainSteps,
  stepKey,
  type ChainAction,
  type ChainStep,
} from "./openbao-local-chain-steps.js";

const steps: ChainStep[] = [
  { number: 1, name: "first", action: "install-login-open", expect: "open" },
  { number: 2, name: "second", action: "apply-wrong-name", expect: "refused" },
  { number: 3, name: "third", action: "close", expect: "paused" },
];

function memoryRecord(
  passed: string[] = [],
  written: string[] = [],
): ChainRecord & {
  keys: Set<string>;
  paths: Set<string>;
} {
  const keys = new Set(passed);
  const paths = new Set(written);
  return {
    keys,
    paths,
    hasPassed: (key) => keys.has(key),
    markPassed: async (key) => {
      keys.add(key);
    },
    hasWritten: (path) => paths.has(path),
    markWritten: async (path) => {
      paths.add(path);
    },
  };
}

function answers(
  byAction: Partial<Record<ChainAction, StepResult | Error>>,
): ChainRunOptions["run"] {
  return vi.fn(async (action: ChainAction): Promise<StepResult> => {
    const answer = byAction[action];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer ?? { result: "unexpected", message: "no answer" };
  });
}

const passing: Partial<Record<ChainAction, StepResult>> = {
  "install-login-open": { result: "open", message: "opened" },
  "apply-wrong-name": { result: "refused", message: "refused" },
  close: { result: "paused", message: "paused" },
};

describe("runChain: every step gives its expected result", () => {
  test("runs each step in order, records it as passed, and says the chain is complete", async () => {
    const record = memoryRecord();
    const print = vi.fn<(line: string) => void>();

    const outcome = await runChain({
      steps,
      record,
      run: answers(passing),
      print,
    });

    expect(outcome).toEqual({ status: "complete" });
    expect([...record.keys]).toEqual(steps.map(stepKey));
    expect(print).toHaveBeenLastCalledWith(
      expect.stringContaining("Every step gave its expected result"),
    );
  });
});

describe("runChain: a step that gives another result", () => {
  test("stops at the first step that gives another result, keeps the record of the steps before it, and names the step to start again at", async () => {
    const record = memoryRecord();
    const print = vi.fn<(line: string) => void>();
    const run = answers({
      ...passing,
      "apply-wrong-name": { result: "applied", message: "applied anyway" },
    });

    const outcome = await runChain({ steps, record, run, print });

    expect(outcome).toEqual({
      status: "stopped",
      step: steps[1],
      final: false,
    });
    expect([...record.keys]).toEqual([stepKey(steps[0] as ChainStep)]);
    expect(print).toHaveBeenCalledWith(
      expect.stringContaining(
        "the expected result is refused, and the step gave applied. applied anyway",
      ),
    );
    expect(print).toHaveBeenCalledWith(
      expect.stringContaining(
        "The run begins at step 2 second, and the steps that passed stay passed.",
      ),
    );
  });

  test("never runs the steps after the one that stopped", async () => {
    const run = answers({
      ...passing,
      "install-login-open": { result: "no", message: "" },
    });

    await runChain({ steps, record: memoryRecord(), run, print: vi.fn() });

    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("runChain: a step that throws", () => {
  test("stops at the step that threw, names its error, and does not mark it passed", async () => {
    const record = memoryRecord();
    const print = vi.fn<(line: string) => void>();
    const run = answers({
      ...passing,
      "apply-wrong-name": new Error("tofu refused"),
    });

    const outcome = await runChain({ steps, record, run, print });

    expect(outcome).toEqual({
      status: "stopped",
      step: steps[1],
      final: false,
    });
    expect(record.keys.has(stepKey(steps[1] as ChainStep))).toBe(false);
    expect(print).toHaveBeenCalledWith(expect.stringContaining("tofu refused"));
  });
});

describe("runChain: the paths the record shows as written", () => {
  test("gives each step the record of the run, so a write marks its path in the record", async () => {
    const record = memoryRecord();
    const run = vi.fn(
      async (
        action: ChainAction,
        context: { written: { mark: (path: string) => Promise<void> } },
      ) => {
        if (action === "apply-wrong-name") {
          await context.written.mark("kore-workers/acme/made-up-payments");
        }
        return passing[action] ?? { result: "unexpected", message: "none" };
      },
    );

    await runChain({ steps, record, run, print: vi.fn() });

    expect(record.paths.has("kore-workers/acme/made-up-payments")).toBe(true);
  });

  test("gives the step a path the record of an earlier start already shows as written", async () => {
    const record = memoryRecord([], ["kore-workers/acme/made-up-payments"]);
    const seen: boolean[] = [];
    const run = vi.fn(
      async (
        action: ChainAction,
        context: { written: { has: (path: string) => boolean } },
      ) => {
        if (action === "apply-wrong-name") {
          seen.push(context.written.has("kore-workers/acme/made-up-payments"));
        }
        return passing[action] ?? { result: "unexpected", message: "none" };
      },
    );

    await runChain({ steps, record, run, print: vi.fn() });

    expect(seen).toEqual([true]);
  });
});

describe("runChain: a second start", () => {
  test("skips the steps that passed in an earlier start, and begins at the step that failed", async () => {
    const record = memoryRecord([stepKey(steps[0] as ChainStep)]);
    const run = answers(passing);

    await runChain({ steps, record, run, print: vi.fn() });

    const actions = vi.mocked(run).mock.calls.map(([action]) => action);
    expect(actions).toEqual(["apply-wrong-name", "close"]);
  });

  test("prints that an earlier start passed each skipped step", async () => {
    const record = memoryRecord([stepKey(steps[0] as ChainStep)]);
    const print = vi.fn<(line: string) => void>();

    await runChain({ steps, record, run: answers(passing), print });

    expect(print).toHaveBeenCalledWith(
      "step 1 first: passed in an earlier start",
    );
  });
});

describe("runChain: a failure that no new start can pass", () => {
  test("says that no new start is possible when a step's message is a final failure, even with the expected result", async () => {
    const record = memoryRecord();
    const print = vi.fn<(line: string) => void>();
    const finalSteps: ChainStep[] = [
      {
        number: 1,
        name: "close-after-proof",
        action: "close",
        expect: "not proved",
      },
    ];
    const run = answers({
      close: {
        result: "not proved",
        message: "The bootstrap policy has ended, 8 hours after the setup.",
      },
    });

    const outcome = await runChain({ steps: finalSteps, record, run, print });

    expect(outcome).toEqual({
      status: "stopped",
      step: finalSteps[0],
      final: true,
    });
    expect(print).toHaveBeenCalledWith(
      expect.stringContaining("No new start is possible."),
    );
    expect(record.keys.size).toBe(0);
  });

  test("says that no new start is possible when a thrown error names a final failure", async () => {
    const print = vi.fn<(line: string) => void>();
    const run = answers({
      close: new Error(
        "The second login still works after the mount was disabled.",
      ),
    });

    const outcome = await runChain({
      steps: [steps[2] as ChainStep],
      record: memoryRecord(),
      run,
      print,
    });

    expect(outcome.status === "stopped" && outcome.final).toBe(true);
  });
});

describe("runChain: a failed read after the first start", () => {
  test("stops before the made-up write, so no value is written, and names the way back", async () => {
    const deps = {
      installAndLogin: vi.fn(async () => undefined),
      open: vi.fn(async () => ({ result: "open", message: "open" })),
      pause: vi.fn(async () => ({ result: "paused", message: "paused" })),
      close: vi.fn(async () => ({ result: "paused", message: "closed" })),
      applyVault: vi.fn(async (name: string) => ({
        result: name === wrongExpectedName ? "refused" : "applied",
        message: "vault",
      })),
      applyCredential: vi.fn(async () => ({
        result: "applied",
        message: "cred",
      })),
      applyMadeUp: vi.fn(async () => ({ result: "applied", message: "made" })),
      applySecretsApi: vi.fn(async () => ({
        result: "applied",
        message: "secrets",
      })),
      writeMadeUp: vi.fn(async () => ({
        result: "written",
        message: "written",
      })),
      restart: vi.fn(async () => ({ result: "restarted", message: "back" })),
      readChecks: vi.fn(async () => {
        throw new Error(
          "the policy read back differs from the file. Way back: mise run secrets-local-chain-way-back",
        );
      }),
    };
    const actions = new ChainActions(deps);
    const printed: string[] = [];

    const outcome = await runChain({
      steps: chainSteps,
      record: memoryRecord(),
      run: (action, context) => actions.run(action, context),
      print: (line) => printed.push(line),
    });

    expect(outcome.status === "stopped" && outcome.step.action).toBe(
      "read-first-start",
    );
    expect(deps.writeMadeUp).not.toHaveBeenCalled();
    expect(printed.join("\n")).toContain(
      "Way back: mise run secrets-local-chain-way-back",
    );
  });
});
