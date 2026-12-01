import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals, terminalError } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import { hcMessage } from "./backend.js";
import type * as ModelCheck from "./model-check.js";
import {
  modelRefusal,
  observeModel,
  unknownModelRefusal,
} from "./model-check.js";
import { displayName } from "./models.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { briefOperand } from "./spawn-hc-brief.js";
import {
  isHeld,
  launchArgs,
  unknownHeldModel,
  verifyThenSend,
} from "./spawn-hc-held.js";
import { SESSION_RECORD_VERSION, type SessionRecord } from "./registry.js";

vi.mock("./backend.js", () => ({
  hcMessage: vi.fn(
    (error: { error: { message: string } }) => `hc: ${error.error.message}`,
  ),
}));
vi.mock("./model-check.js", async (importOriginal) => ({
  ...(await importOriginal<typeof ModelCheck>()),
  observeModel: vi.fn(),
  modelRefusal: vi.fn(),
  unknownModelRefusal: vi.fn(),
}));
vi.mock("./models.js");
vi.mock("./spawn-hc-brief.js");

const CREATED_AT = "2026-01-02T03:04:05.000Z";
const NAME = "image-trust-challenger";
const MODEL = "claude-sonnet-5-5";
const BRIEF = "Decide the question.";
const POINTER = `Your brief is in /main/.kore/brief/${NAME}.md. Read that file in full and do the work it describes.`;

let deps: FakeDeps;
let terminals: FakeTerminals;
let registry: ReturnType<typeof fakeRegistry>;
let admitted: Admitted;
let settled: SessionRecord;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
  await terminals.run({ argv: ["claude"], cwd: "/w" });
  registry = fakeRegistry();
  registry.create.mockResolvedValue(undefined);
  registry.write.mockResolvedValue(undefined);
  vi.mocked(briefOperand).mockResolvedValue(BRIEF);
  vi.mocked(displayName).mockReturnValue("Sonnet 5.5");
  vi.mocked(observeModel).mockResolvedValue({ status: "verified" });
  vi.mocked(modelRefusal).mockReturnValue("REFUSAL.");
  vi.mocked(unknownModelRefusal).mockReturnValue("UNKNOWN.");
  admitted = {
    requested: {
      values: {
        role: "challenger",
        name: NAME,
        brief: BRIEF,
        model: MODEL,
        effort: "high",
      },
      timeoutMs: 60_000,
      tier: { tierSource: "definition" },
    },
    parent: { parent: "t1", delivery: false },
    terminals,
    reserved: { registry: asRegistry(registry), cwd: "/repo", main: "/main" },
  };
  settled = {
    version: SESSION_RECORD_VERSION,
    backend: "hc",
    name: NAME,
    paneId: "t2",
    terminal: "t2",
    model: MODEL,
    role: "challenger",
    effort: "high",
    createdAt: CREATED_AT,
  };
});

describe("isHeld holds only the researcher and the challenger", () => {
  it("holds a researcher or a challenger, and no other role", () => {
    expect(isHeld("researcher")).toBe(true);
    expect(isHeld("challenger")).toBe(true);
    expect(isHeld("reader")).toBe(false);
  });
});

describe("launchArgs gives a held role --hold, and any other role its brief operand", () => {
  it("gives a held role --hold with no brief operand, so no brief file is written", async () => {
    await expect(
      launchArgs(deps.fs, "/main", { name: NAME, role: "challenger" }, BRIEF),
    ).resolves.toStrictEqual(["--hold"]);
    expect(briefOperand).not.toHaveBeenCalled();
  });

  it("gives any other role the brief operand, as before", async () => {
    await expect(
      launchArgs(deps.fs, "/main", { name: NAME, role: "reader" }, BRIEF),
    ).resolves.toStrictEqual([BRIEF]);
    expect(briefOperand).toHaveBeenCalledExactlyOnceWith(
      deps.fs,
      "/main",
      NAME,
      BRIEF,
    );
  });
});

describe("unknownHeldModel refuses a held role's model that has no display name", () => {
  it("names the model in the refusal, when a held role's model has no display name", () => {
    vi.mocked(displayName).mockReturnValue(undefined);

    expect(
      unknownHeldModel({
        name: NAME,
        role: "challenger",
        model: "claude-future-9",
      }),
    ).toBe("UNKNOWN.");
    expect(unknownModelRefusal).toHaveBeenCalledExactlyOnceWith(
      NAME,
      "claude-future-9",
    );
  });

  it("gives no refusal when the held role's model has a display name", () => {
    expect(
      unknownHeldModel({ name: NAME, role: "challenger", model: MODEL }),
    ).toBeUndefined();
    expect(unknownModelRefusal).not.toHaveBeenCalled();
  });

  it("gives no refusal for a role that is not held, whatever its model", () => {
    vi.mocked(displayName).mockReturnValue(undefined);

    expect(
      unknownHeldModel({
        name: NAME,
        role: "reader",
        model: "claude-future-9",
      }),
    ).toBeUndefined();
    expect(unknownModelRefusal).not.toHaveBeenCalled();
  });
});

describe("verifyThenSend sends a verified pane its brief, as a pointer to the brief file", () => {
  it("writes the brief to its file, tells the pane where it is, and reports the pane verified", async () => {
    const run = vi.spyOn(terminals, "send");

    await expect(
      verifyThenSend(deps, admitted, settled, "t2", BRIEF),
    ).resolves.toStrictEqual({ verified: true });

    expect(observeModel).toHaveBeenCalledExactlyOnceWith(
      deps,
      terminals,
      "t2",
      MODEL,
    );
    expect(deps.fs.writeFile).toHaveBeenCalledExactlyOnceWith(
      `/main/.kore/brief/${NAME}.md`,
      BRIEF,
    );
    expect(run).toHaveBeenCalledExactlyOnceWith("t2", POINTER);
    expect(terminals.sent("t2")).toStrictEqual([POINTER]);
    expect(registry.write).not.toHaveBeenCalled();
  });
});

describe("verifyThenSend stops a pane whose model drifted or cannot be observed, sending no brief", () => {
  it("names the refusal and stops the pane, with its record closed as blocked", async () => {
    const observation = { status: "mismatch", seen: "Haiku 5.5" } as const;
    vi.mocked(observeModel).mockResolvedValue(observation);

    await expect(
      verifyThenSend(deps, admitted, settled, "t2", BRIEF),
    ).resolves.toStrictEqual({
      error: "REFUSAL. Its pane was stopped and its record closed as blocked.",
    });

    expect(modelRefusal).toHaveBeenCalledExactlyOnceWith(
      NAME,
      "challenger",
      MODEL,
      observation,
    );
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
    expect(terminals.sent("t2")).toStrictEqual([]);
    expect(await terminals.get("t2")).toMatchObject({ state: "finished" });
    expect(registry.write).toHaveBeenLastCalledWith({
      ...settled,
      closedAt: expect.any(String),
      result: {
        outcome: "blocked",
        at: expect.any(String),
        summary: "REFUSAL.",
      },
    });
  });

  it("stops the pane when its model cannot be observed, with the same refusal", async () => {
    const observation = {
      status: "unobservable",
      reason: "its screen showed no model name within 60 s",
    } as const;
    vi.mocked(observeModel).mockResolvedValue(observation);

    await expect(
      verifyThenSend(deps, admitted, settled, "t2", BRIEF),
    ).resolves.toStrictEqual({
      error: "REFUSAL. Its pane was stopped and its record closed as blocked.",
    });

    expect(modelRefusal).toHaveBeenCalledExactlyOnceWith(
      NAME,
      "challenger",
      MODEL,
      observation,
    );
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
    expect(terminals.sent("t2")).toStrictEqual([]);
  });
});

describe("verifyThenSend keeps a record open when hc cannot stop its pane", () => {
  it("names the close the owner must run, and writes no blocked record", async () => {
    vi.mocked(observeModel).mockResolvedValue({
      status: "mismatch",
      seen: "Haiku 5.5",
    });
    vi.spyOn(terminals, "kill").mockResolvedValueOnce(
      terminalError("unavailable", "hc is down"),
    );

    await expect(
      verifyThenSend(deps, admitted, settled, "t2", BRIEF),
    ).resolves.toStrictEqual({
      error: `REFUSAL. hc could not stop the pane (hc: hc is down); if your terminal spawned it, close it with hc kill t2, then hc rm t2, and the next spawn frees the name; otherwise pick another name.`,
    });
    expect(registry.write).not.toHaveBeenCalledWith(
      expect.objectContaining({ closedAt: expect.any(String) }),
    );
  });
});

describe("verifyThenSend stops a verified pane that hc will not take its brief in", () => {
  it("names hc's refusal, and stops the pane with its record closed as blocked", async () => {
    vi.spyOn(terminals, "send").mockResolvedValueOnce(
      terminalError("unavailable", "hc is down"),
    );

    await expect(
      verifyThenSend(deps, admitted, settled, "t2", BRIEF),
    ).resolves.toStrictEqual({
      error: `hc did not take ${NAME}'s brief: hc: hc is down. Its pane was stopped and its record closed as blocked.`,
    });
    expect(hcMessage).toHaveBeenCalledWith(
      terminalError("unavailable", "hc is down"),
    );
    expect(modelRefusal).not.toHaveBeenCalled();
    expect(await terminals.get("t2")).toMatchObject({ state: "finished" });
    expect(registry.write).toHaveBeenLastCalledWith(
      expect.objectContaining({
        closedAt: expect.any(String),
        result: expect.objectContaining({ outcome: "blocked" }),
      }),
    );
  });
});
