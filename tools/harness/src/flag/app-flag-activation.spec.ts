import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activateAppFlag,
  type ActivationPorts,
  type ActivationReading,
  type AppFlagRequest,
} from "./app-flag-activation.js";
import type { AppWindowInput } from "./app-window-writer.js";
import type { AppFlagWindows, WindowRecord } from "./app-windows.js";
import type {
  ActivationVerdict,
  ActivationWindow,
} from "./activation-verdict-types.js";

const PATH = "infra/environments/vps/flags/leads.json";
const RELEASE = "infra/services/leads.release.json";
const FLAG = "leads.new-checkout";
const APP = "leads";
const ENVIRONMENT = "vps";
const PROOF_ENVIRONMENTS = ["local", "leads--preview"];
const DIGEST = `sha256:${"b".repeat(64)}`;
const OTHER = `sha256:${"c".repeat(64)}`;
const COMMIT = "a".repeat(40);
const REQUEST: AppFlagRequest = {
  app: APP,
  flag: FLAG,
  environment: ENVIRONMENT,
};
const ON = '{\n  "flags": {\n    "leads.new-checkout": true\n  }\n}\n';

const CONFIRMED: ActivationVerdict = {
  verdict: "confirmed",
  cause: "every check in the evidence set held",
  evidence: { set: "availability", signals: ["replicas", "restarts"] },
  baseline: "absent",
};

const proofRecord = (
  environment: string,
  digest: string,
  result: WindowRecord["result"] = "confirmed",
): WindowRecord => ({
  path: `infra/app-outcomes/${environment}/${FLAG}/window.json`,
  flag: FLAG,
  environment,
  kind: "verification",
  result,
  digest,
  start: "2026-12-09T10:00:00.000Z",
  end: "2026-12-09T11:00:00.000Z",
});

function fakeWindows(records: WindowRecord[] = []): AppFlagWindows {
  return {
    list: vi.fn((_flag: string, environment: string) =>
      Promise.resolve(
        records.filter((record) => record.environment === environment),
      ),
    ),
  };
}

function reading(
  overrides: Partial<ActivationReading> = {},
): ActivationReading {
  return {
    window: {} as ActivationWindow,
    start: new Date("2026-12-10T10:00:00.000Z"),
    end: new Date("2026-12-10T11:00:00.000Z"),
    digest: DIGEST,
    commit: COMMIT,
    series: [{ name: "kore:service_replicas_available", value: "2" }],
    ...overrides,
  };
}

function fakePorts(overrides: Partial<ActivationPorts> = {}): ActivationPorts {
  return {
    appDeliveryOn: vi.fn().mockResolvedValue(true),
    readState: vi.fn().mockResolvedValue({
      path: PATH,
      flags: { [FLAG]: false },
    }),
    readRelease: vi.fn().mockResolvedValue({
      path: RELEASE,
      commit: COMMIT,
      digest: DIGEST,
    }),
    readWindow: vi.fn().mockResolvedValue(reading()),
    verdict: vi.fn().mockReturnValue(CONFIRMED),
    windows: fakeWindows([proofRecord("local", DIGEST)]),
    recordOutcome: vi
      .fn<(input: AppWindowInput) => Promise<string>>()
      .mockResolvedValue("infra/app-outcomes/vps/window.json"),
    writeState: vi.fn().mockResolvedValue(undefined),
    activationRecorded: vi.fn().mockResolvedValue(false),
    recordActivation: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

const activate = (ports: ActivationPorts) =>
  activateAppFlag(ports, REQUEST, PROOF_ENVIRONMENTS);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("activateAppFlag refuses to turn a flag on before it reads any evidence", () => {
  it("refuses while app-delivery is off in the environment, and reads nothing", async () => {
    const ports = fakePorts({
      appDeliveryOn: vi.fn().mockResolvedValue(false),
    });

    await expect(activate(ports)).rejects.toThrow(
      `app-delivery is off in ${ENVIRONMENT}, so no app flag turns on there. Turn app-delivery on in its environment overlay, then rerun.`,
    );
    expect(ports.readWindow).not.toHaveBeenCalled();
    expect(ports.writeState).not.toHaveBeenCalled();
  });

  it("refuses a flag the app's state file does not declare, and says platform flags use harness flag activate", async () => {
    const ports = fakePorts({
      readState: vi.fn().mockResolvedValue({ path: PATH, flags: {} }),
    });

    await expect(activate(ports)).rejects.toThrow(
      `${FLAG} is not declared in ${PATH}; declare it there as false, then rerun. A platform flag turns on only through harness flag activate.`,
    );
    expect(ports.readWindow).not.toHaveBeenCalled();
  });

  it("refuses an evidence read that fails, names the read, and changes nothing", async () => {
    const ports = fakePorts({
      readWindow: vi
        .fn()
        .mockRejectedValue(new Error("Prometheus did not answer")),
    });

    await expect(activate(ports)).rejects.toThrow(
      `the evidence read failed, so ${FLAG} stays off: Prometheus did not answer. Fix the read, then rerun.`,
    );
    expect(ports.writeState).not.toHaveBeenCalled();
    expect(ports.recordOutcome).not.toHaveBeenCalled();
  });
});

describe("activateAppFlag keeps a flag off unless the window is confirmed at the app's digest", () => {
  it("refuses a refuted window, names its cause, and writes nothing", async () => {
    const ports = fakePorts({
      verdict: vi.fn().mockReturnValue({
        ...CONFIRMED,
        verdict: "refuted",
        cause: "readiness failed 2 times in the window",
      }),
    });

    await expect(activate(ports)).rejects.toThrow(
      `${FLAG} stays off in ${ENVIRONMENT}: the window is refuted, because readiness failed 2 times in the window. Nothing is recorded.`,
    );
    expect(ports.recordOutcome).not.toHaveBeenCalled();
    expect(ports.writeState).not.toHaveBeenCalled();
  });

  it("refuses an inconclusive window and writes nothing", async () => {
    const ports = fakePorts({
      verdict: vi.fn().mockReturnValue({
        ...CONFIRMED,
        verdict: "inconclusive",
        cause: "missing series: readiness",
      }),
    });

    await expect(activate(ports)).rejects.toThrow(
      "the window is inconclusive, because missing series: readiness",
    );
    expect(ports.writeState).not.toHaveBeenCalled();
    expect(ports.recordOutcome).not.toHaveBeenCalled();
  });

  it("refuses a window measured at a digest other than the app's current digest, and writes nothing", async () => {
    const ports = fakePorts({
      readWindow: vi.fn().mockResolvedValue(reading({ digest: OTHER })),
    });

    await expect(activate(ports)).rejects.toThrow(
      `${FLAG} stays off: the window measured ${OTHER}, but ${RELEASE} sets the current digest to ${DIGEST}. Measure the current digest, then rerun.`,
    );
    expect(ports.recordOutcome).not.toHaveBeenCalled();
    expect(ports.writeState).not.toHaveBeenCalled();
  });

  it("refuses a confirmed window with no flag proof at its digest, and writes nothing", async () => {
    const ports = fakePorts({ windows: fakeWindows([]) });

    await expect(activate(ports)).rejects.toThrow(
      `${FLAG} stays off: no flag proof for ${FLAG} at ${DIGEST} in local or leads--preview. Prove the flag at this digest, then rerun.`,
    );
    expect(ports.writeState).not.toHaveBeenCalled();
  });

  it("a proof recorded at another digest never counts", async () => {
    const ports = fakePorts({
      windows: fakeWindows([proofRecord("local", OTHER)]),
    });

    await expect(activate(ports)).rejects.toThrow("no flag proof");
    expect(ports.writeState).not.toHaveBeenCalled();
  });

  it("a refuted proof at the same digest never counts", async () => {
    const ports = fakePorts({
      windows: fakeWindows([proofRecord("local", DIGEST, "refuted")]),
    });

    await expect(activate(ports)).rejects.toThrow("no flag proof");
  });

  it("a proof in an environment the request does not name never counts", async () => {
    const ports = fakePorts({
      windows: fakeWindows([proofRecord("other-cluster", DIGEST)]),
    });

    await expect(activate(ports)).rejects.toThrow("no flag proof");
  });
});

describe("activateAppFlag turns a flag on as one change with its outcome and ledger event", () => {
  it("records the outcome, then writes the flag on, then records the ledger event", async () => {
    const ports = fakePorts();

    const result = await activate(ports);

    expect(result).toEqual({
      flag: FLAG,
      environment: ENVIRONMENT,
      path: "infra/app-outcomes/vps/window.json",
      proof: {
        environment: "local",
        path: `infra/app-outcomes/local/${FLAG}/window.json`,
      },
      changed: true,
    });
    expect(ports.writeState).toHaveBeenCalledWith(PATH, ON);
    expect(ports.recordActivation).toHaveBeenCalledWith(FLAG, ENVIRONMENT);
    const called = (port: unknown): number =>
      vi.mocked(port as () => void).mock.invocationCallOrder[0] ?? Infinity;
    expect(called(ports.recordOutcome)).toBeLessThan(called(ports.writeState));
    expect(called(ports.writeState)).toBeLessThan(
      called(ports.recordActivation),
    );
  });

  it("writes the outcome with the window's digest, commit, span and verdict", async () => {
    const ports = fakePorts();

    await activate(ports);

    expect(ports.recordOutcome).toHaveBeenCalledWith({
      result: "confirmed",
      app: APP,
      flag: FLAG,
      environment: ENVIRONMENT,
      digest: DIGEST,
      commit: COMMIT,
      window: {
        start: new Date("2026-12-10T10:00:00.000Z"),
        end: new Date("2026-12-10T11:00:00.000Z"),
      },
      evidence: "availability",
      evidenceSet: ["replicas", "restarts"],
      series: [{ name: "kore:service_replicas_available", value: "2" }],
      summary: "every check in the evidence set held",
    });
  });
});

describe("activateAppFlag leaves a flag that is already on alone and makes reruns safe", () => {
  it("leaves the state file and ledger alone when the flag is on and its event is recorded", async () => {
    const ports = fakePorts({
      readState: vi.fn().mockResolvedValue({
        path: PATH,
        flags: { [FLAG]: true },
      }),
      activationRecorded: vi.fn().mockResolvedValue(true),
    });

    const result = await activate(ports);

    expect(result.changed).toBe(false);
    expect(ports.writeState).not.toHaveBeenCalled();
    expect(ports.recordActivation).not.toHaveBeenCalled();
  });

  it("repairs a missing ledger event when the flag is already on", async () => {
    const ports = fakePorts({
      readState: vi.fn().mockResolvedValue({
        path: PATH,
        flags: { [FLAG]: true },
      }),
    });

    await activate(ports);

    expect(ports.writeState).not.toHaveBeenCalled();
    expect(ports.recordActivation).toHaveBeenCalledWith(FLAG, ENVIRONMENT);
  });

  it("a rerun after the flag write failed reuses the outcome and turns the flag on", async () => {
    const recorded = new Map<string, string>();
    const recordOutcome = vi.fn((input: AppWindowInput) => {
      const key = input.window.start.toISOString();
      if (!recorded.has(key)) {
        recorded.set(key, "infra/app-outcomes/vps/window.json");
      }
      return Promise.resolve(recorded.get(key) ?? "");
    });
    const writeState = vi
      .fn()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockResolvedValueOnce(undefined);
    const ports = fakePorts({ recordOutcome, writeState });

    await expect(activate(ports)).rejects.toThrow("disk full");
    await activate(ports);

    expect(recorded.size).toBe(1);
    expect(recordOutcome).toHaveBeenCalledTimes(2);
    expect(writeState).toHaveBeenLastCalledWith(PATH, ON);
  });
});
