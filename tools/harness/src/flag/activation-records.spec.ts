import { describe, expect, it, vi } from "vitest";
import {
  ACTIVATION_RECORDS,
  activationLabels,
  parseActivationRecords,
  withActivationRecord,
  writeActivationRecord,
  type ActivationRecord,
} from "./activation-records.js";
import { FlagError } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

const KORE_AGENTS_FLAG: ActivationRecord = {
  flag: "acme-dns01",
  environment: "vps",
  activatedAt: "2026-12-11T18:45:58.620Z",
  proof: "0217",
};

const TEXT = JSON.stringify({ activations: [KORE_AGENTS_FLAG] }, null, 2);

describe("ACTIVATION_RECORDS", () => {
  it("is the git-tracked file under infra, so every checkout reads the same records", () => {
    expect(ACTIVATION_RECORDS).toBe("infra/activations.yaml");
  });
});

describe("parseActivationRecords", () => {
  it("reads each record's flag, environment, time and proof", () => {
    expect(parseActivationRecords(TEXT)).toEqual([KORE_AGENTS_FLAG]);
  });

  it("reads no records from a missing file", () => {
    expect(parseActivationRecords(null)).toEqual([]);
  });

  it("reads no records from a file with an empty list", () => {
    expect(parseActivationRecords('{"activations": []}')).toEqual([]);
  });

  it.each([
    ["null", "null"],
    ["an activations value that is not a list", '{"activations": 3}'],
    ["an object with no activations key", "{}"],
  ])(
    "refuses a file holding %s, and names the list the file must hold",
    (_, text) => {
      expect(() => parseActivationRecords(text)).toThrow(
        "infra/activations.yaml must hold an `activations` list. Fix the file, then rerun.",
      );
    },
  );

  it("refuses text that is not JSON-compatible YAML, and names the file to fix", () => {
    expect(() => parseActivationRecords("{")).toThrow(FlagError);
    expect(() => parseActivationRecords("{")).toThrow(
      "infra/activations.yaml is not JSON-compatible YAML. Fix the syntax, then rerun.",
    );
  });

  it("refuses a record with no flag, and names the field to add", () => {
    const text = JSON.stringify({
      activations: [{ environment: "vps", activatedAt: "x", proof: "0217" }],
    });
    expect(() => parseActivationRecords(text)).toThrow(
      "infra/activations.yaml: entry 1 has no flag. Add a flag to it, then rerun.",
    );
  });

  it("reads two records of one flag and environment, and refuses neither", () => {
    const measured: ActivationRecord = {
      ...KORE_AGENTS_FLAG,
      proof: "measurement",
    };
    const text = JSON.stringify({
      activations: [KORE_AGENTS_FLAG, measured],
    });
    expect(parseActivationRecords(text)).toEqual([KORE_AGENTS_FLAG, measured]);
  });
});

describe("activationLabels", () => {
  it("names each record as flag@environment, the label the status command reads", () => {
    expect(activationLabels([KORE_AGENTS_FLAG])).toEqual(
      new Set(["acme-dns01@vps"]),
    );
  });
});

describe("withActivationRecord", () => {
  it("adds the record to a file that has none yet", () => {
    const text = withActivationRecord(null, KORE_AGENTS_FLAG);
    expect(parseActivationRecords(text ?? "")).toEqual([KORE_AGENTS_FLAG]);
  });

  it("appends a record for another flag and keeps the records already there", () => {
    const other: ActivationRecord = {
      flag: "in-cluster-ca",
      environment: "vps",
      activatedAt: "2026-12-09T16:13:16.618Z",
      proof: "0185",
    };
    const text = withActivationRecord(TEXT, other);
    expect(parseActivationRecords(text ?? "")).toEqual([
      KORE_AGENTS_FLAG,
      other,
    ]);
  });

  it("adds nothing when the flag and environment already have a record, so a rerun adds no second record", () => {
    const later: ActivationRecord = {
      ...KORE_AGENTS_FLAG,
      activatedAt: "2026-12-11T18:54:37.487Z",
    };
    expect(withActivationRecord(TEXT, later)).toBeUndefined();
  });

  it("records a measurement proof with no idea, as the word measurement", () => {
    const measured: ActivationRecord = {
      flag: "kb-health",
      environment: "local",
      activatedAt: "2026-12-16T00:00:00.000Z",
      proof: "measurement",
    };
    const text = withActivationRecord(null, measured);
    expect(parseActivationRecords(text ?? "")).toEqual([measured]);
  });
});

const MEASURED_IN_LOCAL: ActivationRecord = {
  flag: "kb-health",
  environment: "local",
  activatedAt: "2026-12-16T00:00:00.000Z",
  proof: "measurement",
};

const LIVE_IN_LOCAL: ActivationRecord = {
  ...MEASURED_IN_LOCAL,
  activatedAt: "2026-12-28T00:00:00.000Z",
  proof: "0217",
};

describe("withActivationRecord when the proof changes to or from measurement", () => {
  it("appends the live proof after the measurement record of the same flag and environment, and keeps the measurement record", () => {
    const text = JSON.stringify({ activations: [MEASURED_IN_LOCAL] });
    const next = withActivationRecord(text, LIVE_IN_LOCAL);
    expect(parseActivationRecords(next ?? "")).toEqual([
      MEASURED_IN_LOCAL,
      LIVE_IN_LOCAL,
    ]);
  });

  it("appends the measurement record after the live proof of the same flag and environment", () => {
    const text = JSON.stringify({ activations: [LIVE_IN_LOCAL] });
    const next = withActivationRecord(text, MEASURED_IN_LOCAL);
    expect(parseActivationRecords(next ?? "")).toEqual([
      LIVE_IN_LOCAL,
      MEASURED_IN_LOCAL,
    ]);
  });

  it("adds nothing when the record already holds the measurement proof", () => {
    const text = JSON.stringify({ activations: [MEASURED_IN_LOCAL] });
    expect(
      withActivationRecord(text, {
        ...MEASURED_IN_LOCAL,
        activatedAt: "2026-12-29T00:00:00.000Z",
      }),
    ).toBeUndefined();
  });

  it("adds nothing when the record holds another live proof, since only the measurement proof is appended", () => {
    const text = JSON.stringify({ activations: [LIVE_IN_LOCAL] });
    expect(
      withActivationRecord(text, { ...LIVE_IN_LOCAL, proof: "0218" }),
    ).toBeUndefined();
  });
});

describe("writeActivationRecord appends a measurement change", () => {
  it("writes the live proof after the measurement record of the same flag and environment", async () => {
    const writeFile = vi.fn(() => Promise.resolve());
    const fs = {
      exists: vi.fn(() => Promise.resolve(true)),
      readFile: vi.fn(() =>
        Promise.resolve(JSON.stringify({ activations: [MEASURED_IN_LOCAL] })),
      ),
      writeFile,
    };
    await writeActivationRecord(
      fs as unknown as FileSystem,
      "/repo",
      LIVE_IN_LOCAL,
    );
    expect(writeFile).toHaveBeenCalledWith(
      "/repo/infra/activations.yaml",
      `${JSON.stringify({ activations: [MEASURED_IN_LOCAL, LIVE_IN_LOCAL] }, null, 2)}\n`,
    );
  });
});

describe("writeActivationRecord", () => {
  it("writes the record into the activation file under the checkout when none is recorded yet", async () => {
    const writeFile = vi.fn(() => Promise.resolve());
    const fs = {
      exists: vi.fn(() => Promise.resolve(false)),
      readFile: vi.fn(),
      writeFile,
    };
    await writeActivationRecord(
      fs as unknown as FileSystem,
      "/repo",
      KORE_AGENTS_FLAG,
    );
    expect(writeFile).toHaveBeenCalledWith(
      "/repo/infra/activations.yaml",
      withActivationRecord(null, KORE_AGENTS_FLAG),
    );
  });

  it("writes nothing when the flag and environment already have a record", async () => {
    const writeFile = vi.fn(() => Promise.resolve());
    const fs = {
      exists: vi.fn(() => Promise.resolve(true)),
      readFile: vi.fn(() => Promise.resolve(TEXT)),
      writeFile,
    };
    await writeActivationRecord(fs as unknown as FileSystem, "/repo", {
      ...KORE_AGENTS_FLAG,
      activatedAt: "later",
    });
    expect(writeFile).not.toHaveBeenCalled();
  });
});
