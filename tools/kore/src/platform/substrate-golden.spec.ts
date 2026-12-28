import { describe, expect, test, vi } from "vitest";
import {
  goldenBuildNeeded,
  goldenNeedsBuild,
  parseGoldenMarker,
  type GoldenMarker,
  type GoldenMarkerPorts,
} from "./substrate-golden.js";

const template = "sandbox-0123456789ab";

function markerPorts(read: GoldenMarkerPorts["readMarker"]): GoldenMarkerPorts {
  return { readMarker: vi.fn(read) };
}

describe("goldenBuildNeeded", () => {
  test("needs a golden build when no marker exists", () => {
    expect(goldenBuildNeeded(undefined, template)).toBe(true);
  });

  test("needs a golden build when the marker names another template", () => {
    const other: GoldenMarker = { templateName: "sandbox-fedcba987654" };
    expect(goldenBuildNeeded(other, template)).toBe(true);
  });

  test("needs no golden build when the marker names this template", () => {
    const same: GoldenMarker = { templateName: template };
    expect(goldenBuildNeeded(same, template)).toBe(false);
  });
});

describe("goldenNeedsBuild reads the marker before it decides", () => {
  test("a failed read of the marker ends the start red, and no decision is made", async () => {
    const ports = markerPorts(async () => {
      throw new Error("connection refused");
    });

    await expect(goldenNeedsBuild(ports, template)).rejects.toThrow(
      "connection refused",
    );
    expect(ports.readMarker).toHaveBeenCalledTimes(1);
  });

  test("an absent marker counts as needed", async () => {
    const ports = markerPorts(async () => undefined);

    await expect(goldenNeedsBuild(ports, template)).resolves.toBe(true);
  });
});

describe("parseGoldenMarker", () => {
  test("reads the template name from the marker ConfigMap", () => {
    const text = JSON.stringify({
      data: { templateName: template },
    });

    expect(parseGoldenMarker(text)).toEqual({ templateName: template });
  });

  test("refuses a marker with no template name, and names the ConfigMap", () => {
    expect(() => parseGoldenMarker(JSON.stringify({ data: {} }))).toThrow(
      /kore-local-golden-build.*templateName/s,
    );
  });

  test("refuses a template name that is not sandbox and twelve hex characters", () => {
    const text = JSON.stringify({ data: { templateName: "sandbox-xyz" } });

    expect(() => parseGoldenMarker(text)).toThrow(
      /sandbox-xyz.*sandbox-<12 hexadecimal characters>/s,
    );
  });

  test("refuses text that is not JSON, and names the ConfigMap", () => {
    expect(() => parseGoldenMarker("not json")).toThrow(
      /kore-local-golden-build.*not JSON/s,
    );
  });
});
