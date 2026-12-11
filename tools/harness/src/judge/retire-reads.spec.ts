import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeFields, parseManifest } from "../flag/index.js";
import { outcomeSection, type IdeaRecord } from "../idea/index.js";
import { headOutcomes } from "./activation-outcomes.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";
import { featuresOf } from "./overlay-features.js";
import { readBaseRules, readHeadRecords } from "./retire-reads.js";
import { LOCAL_OVERLAY } from "./retire-precheck.js";

vi.mock("../flag/index.js", () => ({
  FLAG_MANIFEST: "infra/catalog/flags.yaml",
  LOCAL_ENVIRONMENT: "local",
  outcomeFields: vi.fn(),
  parseManifest: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({ outcomeSection: vi.fn() }));
vi.mock("./activation-outcomes.js", () => ({ headOutcomes: vi.fn() }));
vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn() }));

const REPO = "corekraft/kore";
const BASE = "base-sha";
const HEAD = "head-sha";
const RAW = ["api", "-H", "Accept: application/vnd.github.raw"];
const CATALOG = "infra/catalog/flags.yaml";

const api = vi.fn<Api>(() => Promise.resolve(""));

beforeEach(() => {
  vi.clearAllMocks();
  api.mockReset();
  api.mockResolvedValue("");
  vi.mocked(featuresOf).mockReset().mockReturnValue({});
  vi.mocked(parseManifest).mockReset().mockReturnValue([]);
});

describe("readBaseRules", () => {
  it("reads the local overlay and the flag catalog at the base commit", async () => {
    await readBaseRules(api, REPO, BASE);
    expect(api).toHaveBeenNthCalledWith(1, [
      ...RAW,
      `repos/${REPO}/contents/${LOCAL_OVERLAY}?ref=${BASE}`,
    ]);
    expect(api).toHaveBeenNthCalledWith(2, [
      ...RAW,
      `repos/${REPO}/contents/${CATALOG}?ref=${BASE}`,
    ]);
  });

  it("returns the overlay's features and the entries the catalog parses to", async () => {
    const features = { "flag-retire-local": true };
    const entries = [
      {
        name: "ingress-agentgateway",
        kind: "feature" as const,
        applies: ["local"],
        requires: [],
        pending: false,
        notApplicable: [],
      },
    ];
    api
      .mockResolvedValueOnce("overlay text")
      .mockResolvedValueOnce("catalog text");
    vi.mocked(featuresOf).mockReturnValue(features);
    vi.mocked(parseManifest).mockReturnValue(entries);

    expect(await readBaseRules(api, REPO, BASE)).toEqual({ features, entries });
    expect(featuresOf).toHaveBeenCalledWith("overlay text");
    expect(parseManifest).toHaveBeenCalledWith("catalog text");
  });

  it("refuses, naming the overlay, when the base overlay has no features map", async () => {
    vi.mocked(featuresOf).mockReturnValue(null);

    const read = readBaseRules(api, REPO, BASE);
    await expect(read).rejects.toBeInstanceOf(JudgeError);
    await expect(read).rejects.toThrow(LOCAL_OVERLAY);
    await expect(read).rejects.toThrow("features map");
  });
});

describe("readHeadRecords", () => {
  const withOutcome = { slug: "with-outcome" } as unknown as IdeaRecord;
  const withoutOutcome = { slug: "without-outcome" } as unknown as IdeaRecord;
  const texts: Record<string, string> = {
    "with-outcome": "text with an outcome section",
    "without-outcome": "text with no outcome section",
  };
  const source = vi.fn((record: IdeaRecord) =>
    Promise.resolve(texts[record.slug] ?? ""),
  );

  beforeEach(() => {
    vi.mocked(headOutcomes).mockReturnValue({
      list: () => Promise.resolve([withOutcome, withoutOutcome]),
      source,
    });
    vi.mocked(outcomeSection).mockImplementation((text) =>
      text === texts["with-outcome"] ? "outcome section" : undefined,
    );
    vi.mocked(outcomeFields).mockReturnValue(
      new Map([["Flag", "ingress-agentgateway"]]),
    );
  });

  it("gives each record at the head its outcome fields, and an empty map when it has no outcome section", async () => {
    const { fields } = await readHeadRecords(api, REPO, HEAD);

    expect(outcomeFields).toHaveBeenCalledWith("outcome section");
    expect(fields).toEqual([
      new Map([["Flag", "ingress-agentgateway"]]),
      new Map<string, string>(),
    ]);
  });

  it("reads the outcome records of the head commit", async () => {
    await readHeadRecords(api, REPO, HEAD);
    expect(headOutcomes).toHaveBeenCalledWith(api, REPO, HEAD);
  });

  it("lists the head's records and reads each one's source through the head's outcome source", async () => {
    const { records } = await readHeadRecords(api, REPO, HEAD);

    expect(await records.list()).toEqual([withOutcome, withoutOutcome]);
    expect(await records.source(withOutcome)).toBe(
      "text with an outcome section",
    );
    expect(source).toHaveBeenCalledWith(withOutcome);
  });
});
