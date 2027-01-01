import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { measuredFlagsNote } from "./measurement-pointer.js";

vi.mock("node:fs/promises");

const ROOT = "/repo";
const TAIL = "Fix the file, then rerun `kore local up`.\n";

function records(...activations: unknown[]): string {
  return JSON.stringify({ activations }, null, 2);
}

function activation(flag: string, proof: string, environment = "local") {
  return {
    flag,
    environment,
    activatedAt: "2026-12-27T00:00:00.000Z",
    proof,
  };
}

function missing(): Error {
  return Object.assign(new Error("ENOENT: no such file or directory"), {
    code: "ENOENT",
  });
}

beforeEach(() => {
  vi.mocked(readFile).mockReset();
});

describe("measuredFlagsNote", () => {
  it("names each flag on in local under the measurement proof, and the command that shows each flag and its proof", async () => {
    vi.mocked(readFile).mockResolvedValue(
      records(
        activation("review-delta", "measurement"),
        activation("ingress-agentgateway", "measurement"),
        activation("host-published-ports", "0195"),
        activation("gateway-namespace", "measurement", "vps"),
        activation("retired-flag", "measurement"),
      ),
    );
    expect(
      await measuredFlagsNote(ROOT, {
        "review-delta": true,
        "ingress-agentgateway": true,
        "host-published-ports": true,
        "gateway-namespace": true,
        "retired-flag": false,
      }),
    ).toBe(
      "Flags on in local under the measurement proof: ingress-agentgateway, review-delta. Run `harness flag progress --environment local` to see each feature flag and environment flag and its proof. The proof of a harness flag is in infra/activations.yaml.\n",
    );
  });

  it("reads the record file under the root it is given", async () => {
    vi.mocked(readFile).mockResolvedValue(records());
    await measuredFlagsNote(ROOT, {});
    expect(readFile).toHaveBeenCalledWith(
      "/repo/infra/activations.yaml",
      "utf8",
    );
  });

  it("names nothing when every flag on in local rests on a live run, not on measurement", async () => {
    vi.mocked(readFile).mockResolvedValue(
      records(activation("host-published-ports", "0195")),
    );
    expect(
      await measuredFlagsNote(ROOT, { "host-published-ports": true }),
    ).toBeUndefined();
  });

  it("names nothing when the measured flag is off in local now", async () => {
    vi.mocked(readFile).mockResolvedValue(
      records(activation("review-delta", "measurement")),
    );
    expect(
      await measuredFlagsNote(ROOT, { "review-delta": false }),
    ).toBeUndefined();
  });

  it("names nothing when the record file does not exist yet", async () => {
    vi.mocked(readFile).mockRejectedValue(missing());
    expect(
      await measuredFlagsNote(ROOT, { "review-delta": true }),
    ).toBeUndefined();
  });
});

describe("measuredFlagsNote names a flag by its last record in local", () => {
  it("names nothing when a later live proof is the last record of a flag that an earlier measurement recorded", async () => {
    vi.mocked(readFile).mockResolvedValue(
      records(
        activation("review-delta", "measurement"),
        activation("review-delta", "0195"),
      ),
    );
    expect(
      await measuredFlagsNote(ROOT, { "review-delta": true }),
    ).toBeUndefined();
  });

  it("names a flag whose last record is the measurement proof, after an earlier live proof", async () => {
    vi.mocked(readFile).mockResolvedValue(
      records(
        activation("review-delta", "0195"),
        activation("review-delta", "measurement"),
      ),
    );
    expect(await measuredFlagsNote(ROOT, { "review-delta": true })).toBe(
      "Flags on in local under the measurement proof: review-delta. Run `harness flag progress --environment local` to see each feature flag and environment flag and its proof. The proof of a harness flag is in infra/activations.yaml.\n",
    );
  });
});

describe("measuredFlagsNote on a record file it cannot read", () => {
  it("says the record file is not JSON-compatible, and does not throw, when it is broken", async () => {
    vi.mocked(readFile).mockResolvedValue("{ activations: [");
    expect(await measuredFlagsNote(ROOT, { "review-delta": true })).toBe(
      `infra/activations.yaml is not JSON-compatible YAML, so the flags on in local under the measurement proof are not listed. ${TAIL}`,
    );
  });

  it("says the record file has no activations list, and does not throw, when it holds another shape", async () => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ entries: [] }));
    expect(await measuredFlagsNote(ROOT, { "review-delta": true })).toBe(
      "infra/activations.yaml must hold an `activations` list, so the flags on in local under the measurement proof are not listed. Fix the file, then rerun `kore local up`.\n",
    );
  });

  it("says the record file cannot be read, and does not throw, when reading it fails for another reason", async () => {
    vi.mocked(readFile).mockRejectedValue(
      Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
    );
    expect(await measuredFlagsNote(ROOT, { "review-delta": true })).toBe(
      `infra/activations.yaml cannot be read: EACCES: permission denied, so the flags on in local under the measurement proof are not listed. ${TAIL}`,
    );
  });
});
