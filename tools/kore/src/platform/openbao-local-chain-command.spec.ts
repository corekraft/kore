import { describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { ChainDeps, StepResult } from "./openbao-local-chain-actions.js";
import {
  parseChainArgs,
  runChainCommand,
  type CommandDeps,
} from "./openbao-local-chain-command.js";
import type { ChainRecord } from "./openbao-local-chain-run.js";
import type {
  NamespaceEntry,
  NamespaceRecord,
} from "./openbao-local-chain-namespaces.js";

const localRepository = {
  environment: {
    name: "local",
    features: { openbao: true, "openbao-operator-login": true },
  },
} as unknown as Repository;

function memoryRecord(): ChainRecord &
  NamespaceRecord & {
    keys: Set<string>;
    paths: Set<string>;
  } {
  const keys = new Set<string>();
  const paths = new Set<string>();
  const namespaces: Record<string, NamespaceEntry> = {};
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
    namespaceEntry: (name) => namespaces[name],
    markNamespace: async (name, entry) => {
      namespaces[name] = entry;
    },
  };
}

function passingDeps(overrides: Partial<ChainDeps> = {}): ChainDeps {
  const ok = (result: string): StepResult => ({ result, message: result });
  const closes = ["paused", "removed", "not proved"];
  return {
    installAndLogin: async () => undefined,
    open: async () => ok("open"),
    pause: async () => ok("paused"),
    close: async () => ok(closes.shift() ?? "not proved"),
    applyVault: async (name) =>
      ok(name === "kore-local" ? "applied" : "refused"),
    applyCredential: async () => ok("applied"),
    applyMadeUp: async () => ok("applied"),
    applySecretsApi: async () => ok("applied"),
    writeMadeUp: async () => ok("written"),
    restart: async () => ok("restarted"),
    ...overrides,
  };
}

function commandDeps(overrides: Partial<CommandDeps> = {}): CommandDeps {
  return {
    print: vi.fn(),
    error: vi.fn(),
    loadRepository: vi.fn(async () => localRepository),
    currentContext: vi.fn(async () => "k3d-kore-local"),
    openRecord: vi.fn(async () => memoryRecord()),
    buildDeps: vi.fn(() => passingDeps()),
    ...overrides,
  };
}

describe("parseChainArgs", () => {
  test("takes --apply, and no other flag", () => {
    expect(parseChainArgs(["--apply"])).toEqual({
      apply: true,
      wayBack: false,
    });
    expect(parseChainArgs([])).toEqual({ apply: false, wayBack: false });
  });

  test("takes --way-back, which runs the way back and not the steps", () => {
    expect(parseChainArgs(["--way-back"])).toEqual({
      apply: false,
      wayBack: true,
    });
  });

  test("refuses another flag, and names the flags it takes", () => {
    expect(() => parseChainArgs(["--yes"])).toThrow(
      "No flag named --yes. The chain takes --apply, which runs each step, and --way-back",
    );
  });

  test("refuses --apply and --way-back together, and names the command of each", () => {
    expect(() => parseChainArgs(["--apply", "--way-back"])).toThrow(
      "--apply and --way-back cannot be given together. Run mise run secrets-local-chain -- --apply to run the steps, or mise run secrets-local-chain-way-back",
    );
  });
});

describe("runChainCommand with --way-back", () => {
  test("refuses with exit code 1 and names the missing wiring when no way back is wired", async () => {
    const deps = commandDeps();

    const code = await runChainCommand(["--way-back"], deps);

    expect(code).toBe(1);
    expect(deps.error).toHaveBeenCalledWith(
      expect.stringContaining("The way back is not wired to a cluster"),
    );
  });

  test("loads the record of the run and runs the way back on the cluster it is wired to", async () => {
    const record = vi.fn(async () => ({
      namespaceEntry: () => undefined,
      forgetNamespace: async () => undefined,
      startAgain: async () => undefined,
    }));
    const deps = commandDeps({
      wayBack: {
        port: {
          currentContext: async () => "k3d-kore-other",
          uidOf: async () => undefined,
          releaseExists: async () => false,
          uninstall: async () => undefined,
          deleteNamespace: async () => undefined,
        },
        record,
      },
    });

    const code = await runChainCommand(["--way-back"], deps);

    expect(code).toBe(1);
    expect(record).toHaveBeenCalledTimes(1);
    expect(deps.error).toHaveBeenCalledWith(
      expect.stringContaining("The way back runs only on k3d-kore-local"),
    );
  });
});

describe("runChainCommand with --apply: the namespaces", () => {
  test("reads the chain namespaces around each step, so that the run can tell which it made", async () => {
    const uidOf = vi.fn(async () => undefined);
    const deps = commandDeps({ namespaces: { uidOf } });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(0);
    expect(uidOf).toHaveBeenCalledWith("openbao");
    expect(uidOf).toHaveBeenCalledWith("kore-made-up");
  });
});

describe("runChainCommand without --apply", () => {
  test("prints the nine steps, says nothing is changed, and loads nothing from the cluster", async () => {
    const deps = commandDeps();

    const code = await runChainCommand([], deps);

    expect(code).toBe(0);
    expect(deps.print).toHaveBeenCalledWith(
      expect.stringContaining(
        "step 4 prepare-then-close: prepare-close, expected result paused.",
      ),
    );
    expect(deps.print).toHaveBeenCalledWith(
      "step 9 close-again: close, expected result not proved",
    );
    expect(deps.print).toHaveBeenLastCalledWith(
      "Nothing is changed. Run again with --apply to run the steps.",
    );
    expect(deps.loadRepository).not.toHaveBeenCalled();
    expect(deps.openRecord).not.toHaveBeenCalled();
  });

  test("refuses another flag with exit code 2, and changes nothing", async () => {
    const deps = commandDeps();

    const code = await runChainCommand(["--yes"], deps);

    expect(code).toBe(2);
    expect(deps.error).toHaveBeenCalledWith(
      expect.stringContaining("No flag named --yes"),
    );
    expect(deps.loadRepository).not.toHaveBeenCalled();
  });
});

describe("runChainCommand with --apply: the preflight", () => {
  test("stops before any step when the context is wrong, and changes nothing", async () => {
    const deps = commandDeps({
      currentContext: vi.fn(async () => "k3d-other"),
    });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(1);
    expect(deps.error).toHaveBeenCalledWith(
      expect.stringContaining("The current kube context is k3d-other"),
    );
    expect(deps.openRecord).not.toHaveBeenCalled();
    expect(deps.buildDeps).not.toHaveBeenCalled();
  });

  test("stops before any step when a flag is off", async () => {
    const off = {
      environment: { name: "local", features: { openbao: false } },
    } as unknown as Repository;
    const deps = commandDeps({ loadRepository: vi.fn(async () => off) });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(1);
    expect(deps.error).toHaveBeenCalledWith(
      expect.stringContaining("The flag openbao is off in environment local"),
    );
    expect(deps.openRecord).not.toHaveBeenCalled();
  });
});

describe("runChainCommand with --apply: the paths the record shows", () => {
  test("gives the made-up write the paths the record of the run shows as written", async () => {
    const record = memoryRecord();
    await record.markWritten("kore-workers/acme/made-up-payments");
    const writeMadeUp = vi.fn(async () => ({
      result: "written",
      message: "ok",
    }));
    const deps = commandDeps({
      openRecord: vi.fn(async () => record),
      buildDeps: vi.fn(() => passingDeps({ writeMadeUp })),
    });

    await runChainCommand(["--apply"], deps);

    expect(writeMadeUp).toHaveBeenCalledWith(
      expect.objectContaining({ has: expect.any(Function) }),
    );
    const [written] = writeMadeUp.mock.calls[0] as unknown as [
      { has: (path: string) => boolean },
    ];
    expect(written.has("kore-workers/acme/made-up-payments")).toBe(true);
  });
});

describe("runChainCommand with --apply: the run", () => {
  test("runs every step with the record and exits 0 when each gives its expected result", async () => {
    const record = memoryRecord();
    const deps = commandDeps({ openRecord: vi.fn(async () => record) });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(0);
    expect(record.keys.size).toBe(9);
  });

  test("exits 1, prints the step to start again at, and keeps the steps that passed", async () => {
    const record = memoryRecord();
    const deps = commandDeps({
      openRecord: vi.fn(async () => record),
      buildDeps: vi.fn(() =>
        passingDeps({
          close: async () => ({ result: "not proved", message: "no" }),
        }),
      ),
    });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(1);
    expect(deps.print).toHaveBeenCalledWith(
      expect.stringContaining(
        "step 4 prepare-then-close stopped: the expected result is paused, and the step gave not proved. no",
      ),
    );
    expect(record.keys.size).toBe(3);
  });

  test("reports an error from loading the repository, and exits 1", async () => {
    const deps = commandDeps({
      loadRepository: vi.fn(async () => {
        throw new Error("no environment named local");
      }),
    });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(1);
    expect(deps.error).toHaveBeenCalledWith("no environment named local");
  });
});

describe("runChainCommand with --apply: a refused made-up value", () => {
  test("stops at the made-up write, exits 1, and prints the path that OpenBao refused", async () => {
    const record = memoryRecord();
    const refused: StepResult = {
      result: "refused",
      message:
        "kore-workers/globex/made-up-payments: refused: status 400. The role may only create a value, so a path that already holds one is not written again.",
    };
    const deps = commandDeps({
      openRecord: vi.fn(async () => record),
      buildDeps: vi.fn(() => passingDeps({ writeMadeUp: async () => refused })),
    });

    const code = await runChainCommand(["--apply"], deps);

    expect(code).toBe(1);
    expect(deps.print).toHaveBeenCalledWith(
      expect.stringContaining(
        "step 6 write-made-up-values stopped: the expected result is written, and the step gave refused. kore-workers/globex/made-up-payments: refused: status 400.",
      ),
    );
    expect(record.keys.size).toBe(5);
  });
});
