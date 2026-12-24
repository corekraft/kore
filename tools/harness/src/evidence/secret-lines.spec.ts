import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { secretLineMessage, secretLines } from "./secret-lines.js";
import { FINDINGS_EXIT, scanArgs } from "./scan.js";

vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  scanArgs: vi.fn(() => ["stdin"]),
}));

const scannerReplying = (code: number, stdout = "", stderr = "") =>
  ({
    run: vi.fn(async () => ({ stdout, stderr, code })),
  }) as unknown as Runner;

const finding = (detector: string, raw: string) =>
  `${JSON.stringify({ DetectorName: detector, Raw: raw })}\n`;

describe("secretLines", () => {
  it("each secret scan uses the same rules: the scanner is handed the scan args of the repository root", async () => {
    const runner = scannerReplying(0);
    await secretLines("ledger.jsonl", "clean", runner, "/repo");
    expect(scanArgs).toHaveBeenCalledWith("/repo");
    expect(runner.run).toHaveBeenCalledWith("trufflehog", ["stdin"], {
      input: "clean",
      cwd: "/repo",
    });
  });

  it("each secret scan uses the same rules: a missing rule file stops the scan before the scanner starts", async () => {
    vi.mocked(scanArgs).mockImplementationOnce(() => {
      throw new Error(
        "The secret scan has no rule file at /repo/tools/image-secret-scan/rules.yaml, so nothing is scanned.",
      );
    });
    const runner = scannerReplying(0);
    await expect(
      secretLines("ledger.jsonl", "clean", runner, "/repo"),
    ).rejects.toThrow(
      "has no rule file at /repo/tools/image-secret-scan/rules.yaml",
    );
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("names the file and the line of each secret value the scan flags", async () => {
    const text = 'first line\n{"key":"AKIA-VALUE"}\n';
    const runner = scannerReplying(FINDINGS_EXIT, finding("AWS", "AKIA-VALUE"));
    expect(await secretLines("ledger.jsonl", text, runner, "/repo")).toEqual([
      { file: "ledger.jsonl", line: 2, detector: "AWS" },
    ]);
  });

  it("reports a line it cannot place as unplaced, not as line zero", async () => {
    const runner = scannerReplying(FINDINGS_EXIT, finding("AWS", "missing"));
    expect(await secretLines("ledger.jsonl", "clean", runner, "/repo")).toEqual(
      [{ file: "ledger.jsonl", line: null, detector: "AWS" }],
    );
  });

  it("reports nothing for a file the scan clears", async () => {
    const runner = scannerReplying(0);
    expect(await secretLines("ledger.jsonl", "clean", runner, "/repo")).toEqual(
      [],
    );
  });

  it("refuses to call a file clean when the scanner itself fails, naming the scanner", async () => {
    const runner = scannerReplying(2, "", "not installed");
    await expect(
      secretLines("ledger.jsonl", "text", runner, "/repo"),
    ).rejects.toThrow(/could not scan ledger\.jsonl \(exit 2\).*mise install/);
  });
});

describe("secretLineMessage", () => {
  it("names the file and the line, and never the value", () => {
    const message = secretLineMessage({
      file: "ledger.jsonl",
      line: 2,
      detector: "AWS",
    });
    expect(message).toContain(
      "ledger.jsonl holds a secret the scan flags (AWS) at line 2",
    );
    expect(message).toContain("The value is not shown");
  });

  it("says a line the scan could not place is unplaced", () => {
    expect(
      secretLineMessage({ file: "ledger.jsonl", line: null, detector: "AWS" }),
    ).toContain("at a line the scan could not place");
  });
});
