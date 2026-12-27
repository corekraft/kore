import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearanceAccepted, nonprodClearanceAccepted } from "../flag/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { headOutcomes } from "./activation-outcomes.js";
import { activationCheck, type ActivationResult } from "./activation.js";
import {
  catalogRequires,
  commentBody,
  headOverlayNames,
  readOverlayPair,
  readRecordsPair,
} from "./activation-read.js";
import { activationOf, type ActivationTarget } from "./activation-run.js";
import type { ChangedFile } from "./diff.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";

vi.mock("../flag/index.js", () => ({
  ACTIVATION_RECORDS: "infra/activations.yaml",
  clearanceAccepted: vi.fn(),
  nonprodClearanceAccepted: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./activation-outcomes.js", () => ({ headOutcomes: vi.fn() }));
vi.mock("./activation.js", () => ({ activationCheck: vi.fn() }));
vi.mock("./activation-read.js", () => ({
  catalogRequires: vi.fn(),
  commentBody: vi.fn(),
  headOverlayNames: vi.fn(),
  readOverlayPair: vi.fn(),
  readRecordsPair: vi.fn(),
}));
vi.mock("./manifest-source.js", () => ({ mergeBaseOf: vi.fn() }));

type Pair = Awaited<ReturnType<typeof readOverlayPair>>;

const REPO = "corekraft/kore";
const BASE = "base-sha";
const HEAD = "head-sha";
const MERGE = "merge-base-sha";
const MAIN = "/checkout/main";
const API = vi.fn(async () => "") as unknown as Api;
const FS = { tag: "file system" };
const DEPS = { fs: FS };
const CONTEXT = { deps: DEPS } as unknown as CommandContext;
const OUTCOMES = { tag: "head outcomes" } as unknown as ReturnType<
  typeof headOutcomes
>;
const RESULT = { flips: [], refusals: ["one refusal"] } as ActivationResult;
const PAIR = { environment: "local", path: "x" } as unknown as Pair;
const REQUIRES = vi.fn(async (flag: string) => [`requires ${flag}`]);

const file = (path: string, deleted = false): ChangedFile =>
  ({ path, deleted }) as ChangedFile;

function target(overrides: Partial<ActivationTarget> = {}): ActivationTarget {
  return {
    repo: REPO,
    baseSha: BASE,
    headSha: HEAD,
    body: "the pull request body",
    files: [],
    api: API,
    ...overrides,
  };
}

function input() {
  const call = vi.mocked(activationCheck).mock.calls[0]?.[0];
  if (call === undefined) {
    throw new Error("activationCheck was not called");
  }
  return call;
}

async function checkedInput(overrides: Partial<ActivationTarget> = {}) {
  await activationOf(CONTEXT, target(overrides));
  return input();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  vi.mocked(mergeBaseOf).mockResolvedValue(MERGE);
  vi.mocked(readOverlayPair).mockResolvedValue(PAIR);
  vi.mocked(catalogRequires).mockResolvedValue(REQUIRES);
  vi.mocked(headOutcomes).mockReturnValue(OUTCOMES);
  vi.mocked(clearanceAccepted).mockResolvedValue(true);
  vi.mocked(commentBody).mockResolvedValue(undefined);
  vi.mocked(activationCheck).mockResolvedValue(RESULT);
});

describe("activationOf reads the overlays of changed environment files", () => {
  it("reads each changed environment file against the merge base and the head", async () => {
    await activationOf(
      CONTEXT,
      target({
        files: [
          file("infra/environments/local/environment.yaml"),
          file("infra/environments/vps/environment.yaml"),
        ],
      }),
    );
    expect(readOverlayPair).toHaveBeenCalledTimes(2);
    expect(readOverlayPair).toHaveBeenNthCalledWith(
      1,
      API,
      REPO,
      MERGE,
      HEAD,
      "infra/environments/local/environment.yaml",
    );
    expect(readOverlayPair).toHaveBeenNthCalledWith(
      2,
      API,
      REPO,
      MERGE,
      HEAD,
      "infra/environments/vps/environment.yaml",
    );
  });

  it("asks for the merge base of the base and the head", async () => {
    await activationOf(CONTEXT, target());
    expect(mergeBaseOf).toHaveBeenCalledWith(API, REPO, BASE, HEAD);
  });

  it("skips a deleted environment file and any other changed path", async () => {
    await activationOf(
      CONTEXT,
      target({
        files: [
          file("infra/environments/local/environment.yaml", true),
          file("infra/environments/local/notes.yaml"),
          file("docs/index.md"),
        ],
      }),
    );
    expect(readOverlayPair).not.toHaveBeenCalled();
  });

  it("reads the activations file only when the change touches it, and hands the check its pair", async () => {
    const RECORDS_PAIR = { path: "infra/activations.yaml" };
    vi.mocked(readRecordsPair).mockResolvedValue(RECORDS_PAIR as never);
    const touched = await checkedInput({
      files: [file("infra/activations.yaml")],
    });
    expect(readRecordsPair).toHaveBeenCalledWith(API, REPO, MERGE, HEAD);
    expect(touched.records).toBe(RECORDS_PAIR);
    vi.clearAllMocks();
    const untouched = await checkedInput({ files: [file("docs/index.md")] });
    expect(readRecordsPair).not.toHaveBeenCalled();
    expect(untouched.records).toBeUndefined();
  });

  it("hands the check the overlay pairs it read", async () => {
    const checked = await checkedInput({
      files: [file("infra/environments/local/environment.yaml")],
    });
    expect(checked.overlays).toEqual([PAIR]);
  });
});

describe("activationOf reads every environment overlay at the head for the check", () => {
  const NAMES = [
    { environment: "vps", kubeContext: "kore-vps" },
    { environment: "nonprod" },
  ];

  it("reads the unchanged overlays at the head, when the change touches none of them", async () => {
    vi.mocked(headOverlayNames).mockResolvedValue(NAMES);
    const checked = await checkedInput({ files: [file("docs/index.md")] });
    expect(readOverlayPair).not.toHaveBeenCalled();
    expect(await checked.environments()).toBe(NAMES);
    expect(headOverlayNames).toHaveBeenCalledWith(API, REPO, HEAD);
  });

  it("reads the overlays only when the check asks, so a change with no flip reads none", async () => {
    await checkedInput({ files: [file("docs/index.md")] });
    expect(headOverlayNames).not.toHaveBeenCalled();
  });

  it("rejects with the reader's cause when the head's overlays cannot be read", async () => {
    vi.mocked(headOverlayNames).mockRejectedValue(new Error("listing failed"));
    const checked = await checkedInput();
    await expect(checked.environments()).rejects.toThrow("listing failed");
  });
});

describe("activationOf passes the target to the check", () => {
  it("hands the check the body, the changed files, and the head's outcomes", async () => {
    const files = [file("docs/index.md")];
    const checked = await checkedInput({ files });
    expect(checked.body).toBe("the pull request body");
    expect(checked.files).toEqual(files);
    expect(checked.outcomes).toBe(OUTCOMES);
    expect(headOutcomes).toHaveBeenCalledWith(API, REPO, HEAD);
  });

  it("returns the check's result", async () => {
    expect(await activationOf(CONTEXT, target())).toBe(RESULT);
  });

  it("reads a comment through the target's api and repository", async () => {
    vi.mocked(commentBody).mockResolvedValue("a comment");
    const checked = await checkedInput();
    expect(await checked.comment("42")).toBe("a comment");
    expect(commentBody).toHaveBeenCalledWith(API, REPO, "42");
  });
});

describe("activationOf answers requires from the head's catalog", () => {
  it("answers a flag's requirements from the catalog read at the head", async () => {
    const checked = await checkedInput();
    expect(catalogRequires).toHaveBeenCalledWith(API, REPO, HEAD);
    expect(await checked.requires("ingress")).toEqual(["requires ingress"]);
  });

  it("rejects with the same cause when the head's catalog cannot be read", async () => {
    vi.mocked(catalogRequires).mockRejectedValue(
      new Error("catalog unreadable"),
    );
    const checked = await checkedInput();
    await expect(checked.requires("ingress")).rejects.toThrow(
      "catalog unreadable",
    );
  });
});

describe("activationOf answers clearance from the bundle's main root", () => {
  it("accepts clearance the main root's clearance accepts", async () => {
    const checked = await checkedInput();
    expect(bundleMainRoot).toHaveBeenCalledWith(DEPS);
    expect(await checked.clearance()).toBe(true);
    expect(clearanceAccepted).toHaveBeenCalledWith(FS, MAIN);
  });

  it("refuses clearance without reading it when the bundle has no main root", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    const checked = await checkedInput();
    expect(await checked.clearance()).toBe(false);
    expect(clearanceAccepted).not.toHaveBeenCalled();
  });

  it("reads the nonprod clearance from the main root's local overlay", async () => {
    vi.mocked(nonprodClearanceAccepted).mockResolvedValue(true);
    const checked = await checkedInput();
    expect(await checked.nonprodAccepted?.()).toBe(true);
    expect(nonprodClearanceAccepted).toHaveBeenCalledWith(FS, MAIN);
  });
});

describe("activationOf answers the owner's stop", () => {
  it("uses the stop the target gives", async () => {
    const stop = vi.fn(async () => "the owner stopped it");
    const checked = await checkedInput({ stop });
    expect(await checked.stop()).toBe("the owner stopped it");
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("rejects, so the activation cannot pass, when the target gives no stop", async () => {
    const checked = await checkedInput();
    await expect(checked.stop()).rejects.toThrow(
      "the owner's stop was not read for this precheck, so an activation cannot pass",
    );
  });
});
