import { describe, expect, it } from "vitest";
import { SCAN_ARGS, findingMessage, findingsOf, scanArgs } from "./scan.js";

const RAW = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");
const LOG =
  '{"level":"info-0","ts":"2026-11-29T01:25:40Z","logger":"trufflehog","msg":"finished scanning","chunks":1}';
const HIT = JSON.stringify({
  DetectorName: "Github",
  Raw: RAW,
  Verified: false,
});

describe("the secret scan runs TruffleHog on its input text", () => {
  it("scans stdin offline, and fails on a finding", () => {
    expect(SCAN_ARGS).toEqual([
      "stdin",
      "--results=verified,unknown,unverified",
      "--no-update",
      "--no-verification",
      "--no-ignore-tag",
      "--fail",
      "--no-color",
      "--json",
    ]);
  });

  it("passes --no-verification to the scanner, so the secret scan runs offline", () => {
    expect(SCAN_ARGS).toContain("--no-verification");
  });

  it("reports a finding even on a line tagged trufflehog:ignore", () => {
    expect(SCAN_ARGS).toContain("--no-ignore-tag");
  });
});

describe("each secret scan uses the same rules: scanArgs hands the scanner the rule file of the repository", () => {
  it("passes the rule file with --config after the scan options", () => {
    expect(scanArgs("/repo", () => true)).toEqual([
      ...SCAN_ARGS,
      "--config=/repo/tools/image-secret-scan/rules.yaml",
    ]);
  });

  it("refuses to scan when the rule file is missing, naming its path and the fix", () => {
    expect(() => scanArgs("/repo", () => false)).toThrow(
      "The secret scan has no rule file at /repo/tools/image-secret-scan/rules.yaml, so nothing is scanned. Restore it with git checkout -- tools/image-secret-scan/rules.yaml, then rerun the scan.",
    );
  });
});

describe("findingsOf reads each finding from the scanner's output", () => {
  it("returns the detector and the matched text of each finding, skipping log lines", () => {
    expect(findingsOf(`${LOG}\n${HIT}\n`)).toEqual([
      { detector: "Github", raw: RAW },
    ]);
  });

  it("returns nothing when the scanner reports no finding", () => {
    expect(findingsOf(`${LOG}\n`)).toEqual([]);
  });

  it("names a finding of a rule in the rule file by the rule's name, not by CustomRegex", () => {
    const custom = JSON.stringify({
      DetectorName: "CustomRegex",
      ExtraData: { name: "claude-token" },
      Raw: RAW,
    });
    expect(findingsOf(`${LOG}\n${custom}\n`)).toEqual([
      { detector: "claude-token", raw: RAW },
    ]);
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
