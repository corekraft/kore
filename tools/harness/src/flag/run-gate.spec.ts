import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import {
  fakeFileSystem,
  fakeRepository,
  type FakeIdea,
} from "./flag-support.js";
import { environments, readOverlay } from "./overlay.js";
import { lines, type Judge } from "./proof.js";
import {
  failedRuns,
  isRunRefusal,
  RUN_GATE_FLAG,
  runGateOn,
  withRunGate,
  type FailedRuns,
} from "./run-gate.js";

vi.mock("../idea/index.js");
vi.mock("./overlay.js");
vi.mock("./proof.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./proof.js")>()),
  lines: vi.fn(),
}));

const ROOT = "/repo";
const RUN = "run-7";

const sections = new Map<string, Map<string, string>>();

const record = (
  number: string,
  fields: Record<string, string | undefined>,
): FakeIdea => {
  const present = new Map<string, string>();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      present.set(key, value);
    }
  }
  const text = `section-${number}`;
  sections.set(text, present);
  return { number, path: `docs/ideas/${number}-proof.md`, text };
};

const verification = {
  Kind: "verification",
  Source: "live-run",
  Environment: "local",
  Run: RUN,
};

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) =>
    text === "" ? undefined : text,
  );
  vi.mocked(lines).mockImplementation(
    (text) => sections.get(text) ?? new Map<string, string>(),
  );
});

describe("runGateOn reads the proof-run-gate flag from the local overlay", () => {
  const localOverlay = (features: Record<string, boolean>) => ({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
    production: false,
  });

  it("is on when the local overlay turns proof-run-gate on", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      localOverlay({ [RUN_GATE_FLAG]: true }),
    );
    expect(await runGateOn(fakeFileSystem(), ROOT)).toBe(true);
  });

  it("is off when the local overlay sets proof-run-gate to false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      localOverlay({ [RUN_GATE_FLAG]: false }),
    );
    expect(await runGateOn(fakeFileSystem(), ROOT)).toBe(false);
  });

  it("is off when the local overlay does not declare proof-run-gate", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(localOverlay({}));
    expect(await runGateOn(fakeFileSystem(), ROOT)).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    expect(await runGateOn(fakeFileSystem(), ROOT)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});

describe("failedRuns names each shared run with a refuted or inconclusive verification", () => {
  it("names the run with the flag and the record of the failure", async () => {
    const repo = fakeRepository([
      record("0001", { ...verification, Result: "confirmed", Flag: "alpha" }),
      record("0002", { ...verification, Result: "refuted", Flag: "beta" }),
    ]);
    expect(await failedRuns(repo)).toEqual(
      new Map([
        [
          RUN,
          {
            flag: "beta",
            path: "docs/ideas/0002-proof.md",
            result: "refuted",
          },
        ],
      ]),
    );
  });

  it("counts an inconclusive verification as a failure too", async () => {
    const repo = fakeRepository([
      record("0001", {
        ...verification,
        Result: "inconclusive",
        Flag: "beta",
      }),
    ]);
    expect((await failedRuns(repo)).get(RUN)).toEqual({
      flag: "beta",
      path: "docs/ideas/0001-proof.md",
      result: "inconclusive",
    });
  });

  it("names the first failed record of a run when two of its records fail", async () => {
    const repo = fakeRepository([
      record("0001", { ...verification, Result: "refuted", Flag: "beta" }),
      record("0002", { ...verification, Result: "refuted", Flag: "gamma" }),
    ]);
    expect((await failedRuns(repo)).get(RUN)?.flag).toBe("beta");
  });

  it.each([
    ["a confirmed record", { Result: "confirmed", Flag: "beta" }],
    [
      "a record with no Run line",
      { Result: "refuted", Flag: "beta", Run: undefined },
    ],
    [
      "a record with an empty Run line",
      { Result: "refuted", Flag: "beta", Run: "" },
    ],
    [
      "a record that is not a verification",
      { Result: "refuted", Flag: "beta", Kind: "experiment" },
    ],
    ["a record that names no flag", { Result: "refuted", Flag: undefined }],
  ])("ignores %s", async (_, change) => {
    const repo = fakeRepository([
      record("0001", { ...verification, ...change }),
    ]);
    expect((await failedRuns(repo)).size).toBe(0);
  });
});

describe("withRunGate refuses a confirmed record of a failed shared run", () => {
  const failedBeta: FailedRuns = new Map([
    [
      RUN,
      { flag: "beta", path: "docs/ideas/0002-proof.md", result: "refuted" },
    ],
  ]);
  const confirmedAlpha = {
    ...verification,
    Result: "confirmed",
    Flag: "alpha",
  };
  const { Run: _run, ...confirmedWithoutRun } = confirmedAlpha;

  it("refuses it, naming the failed flag, its record and the next step", () => {
    const judge = vi.fn<Judge>(() => undefined);
    const reason = withRunGate(judge, failedBeta)(
      "docs/ideas/0001-proof.md",
      new Map(Object.entries(confirmedAlpha)),
    );
    expect(reason).toBe(
      "docs/ideas/0001-proof.md: shared run run-7 failed, because beta is refuted in docs/ideas/0002-proof.md; run each flag again under a new run name",
    );
  });

  it("leaves a record of a run that did not fail to the judge it wraps", () => {
    const judge = vi.fn<Judge>(() => "its chart differs");
    const fields = new Map(Object.entries({ ...confirmedAlpha, Run: "run-8" }));
    expect(
      withRunGate(judge, failedBeta)("docs/ideas/0003-proof.md", fields),
    ).toBe("its chart differs");
    expect(judge).toHaveBeenCalledWith("docs/ideas/0003-proof.md", fields);
  });

  it("leaves a record with no Run line to the judge it wraps", () => {
    const judge = vi.fn<Judge>(() => undefined);
    const fields = new Map(Object.entries(confirmedWithoutRun));
    expect(
      withRunGate(judge, failedBeta)("docs/ideas/0003-proof.md", fields),
    ).toBeUndefined();
    expect(judge).toHaveBeenCalledWith("docs/ideas/0003-proof.md", fields);
  });
});

describe("isRunRefusal recognises the refusal of a failed shared run", () => {
  it("is true for the refusal a failed shared run gets", () => {
    expect(
      isRunRefusal(
        "docs/ideas/0001-proof.md: shared run run-7 failed, because beta is refuted in docs/ideas/0002-proof.md; run each flag again under a new run name",
      ),
    ).toBe(true);
  });

  it("is false for a refusal over a chart lock, which keeps its own advice", () => {
    expect(
      isRunRefusal(
        "docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0)",
      ),
    ).toBe(false);
  });
});
