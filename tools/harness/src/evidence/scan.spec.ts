import { describe, expect, it } from "vitest";
import { SCAN_ARGS, findingMessage, findingsOf, scanFix } from "./scan.js";

const RAW = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");
const LOG =
  '{"level":"info-0","ts":"2026-11-29T01:25:40Z","logger":"trufflehog","msg":"finished scanning","chunks":1}';
const HIT = JSON.stringify({
  DetectorName: "Github",
  Raw: RAW,
  Verified: false,
});

describe("the secret scan runs the same TruffleHog check as mise run scan-secrets", () => {
  it("scans stdin with the scan task's rule file and flags, failing on a finding", () => {
    expect(SCAN_ARGS).toEqual([
      "stdin",
      "--config=tools/image-secret-scan/rules.yaml",
      "--results=verified,unknown,unverified",
      "--no-update",
      "--fail",
      "--no-color",
      "--json",
    ]);
  });
});

describe("scanFix names what to check when the scan cannot run", () => {
  it("names the rule file of the checkout and how to get the scanner", () => {
    expect(scanFix("/repo")).toBe(
      "The scan reads the rule file /repo/tools/image-secret-scan/rules.yaml: check that the file exists, and install the pinned scanner with `mise install`",
    );
  });
});

describe("findingsOf reads each finding from the scanner's output", () => {
  it("returns the detector and the matched text of each finding, skipping log lines", () => {
    expect(findingsOf(`${LOG}\n${HIT}\n`)).toEqual([
      { detector: "Github", raw: RAW },
    ]);
  });

  it("names a finding of the rule file by the rule's own name", () => {
    const hit = JSON.stringify({
      DetectorName: "CustomRegex",
      ExtraData: { name: "made-up-rule" },
      Raw: RAW,
    });
    expect(findingsOf(`${hit}\n`)).toEqual([
      { detector: "made-up-rule", raw: RAW },
    ]);
  });

  it("returns nothing when the scanner reports no finding", () => {
    expect(findingsOf(`${LOG}\n`)).toEqual([]);
  });
});

describe("findingMessage names where a hit is and never repeats the secret", () => {
  it("names the detector and the body line of the match", () => {
    const body = `line one\nline two\ntoken ${RAW} end\n`;
    const message = findingMessage(body, { detector: "Github", raw: RAW });
    expect(message).toBe(
      "The evidence matched a secret the scan flags (Github) at line 3 of the body, so nothing was posted. Remove the secret from the command or its output, then rerun harness pr evidence.",
    );
    expect(message).not.toContain(RAW);
  });

  it("says the line is unknown when the match cannot be placed in the body", () => {
    expect(
      findingMessage("no match here\n", { detector: "Github", raw: RAW }),
    ).toContain("at a line the scan could not place");
  });
});
