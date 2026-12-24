import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  SecretScanError,
  secretLineMessage,
  secretLines,
} from "./secret-lines.js";
import { FINDINGS_EXIT } from "./scan.js";

const scannerReplying = (code: number, stdout = "", stderr = "") =>
  ({
    run: vi.fn(async () => ({ stdout, stderr, code })),
  }) as unknown as Runner;

const finding = (detector: string, raw: string) =>
  `${JSON.stringify({ DetectorName: detector, Raw: raw })}\n`;

describe("secretLines", () => {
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
    ).rejects.toThrow(
      /could not scan ledger\.jsonl \(exit 2\): not installed\. Fix the cause the scanner names, then rerun/,
    );
  });

  it("names the cause to fix when the scanner exits with error output", async () => {
    const runner = scannerReplying(2, "", "bad config");
    await expect(
      secretLines("ledger.jsonl", "text", runner, "/repo"),
    ).rejects.toThrow(
      "The secret scan could not scan ledger.jsonl (exit 2): bad config. Fix the cause the scanner names, then rerun.",
    );
  });

  it("names the scanner check and install steps when the scanner exits with no output", async () => {
    const runner = scannerReplying(2, "", "");
    await expect(
      secretLines("ledger.jsonl", "text", runner, "/repo"),
    ).rejects.toThrow(
      "The secret scan could not scan ledger.jsonl (exit 2): no output. Run 'trufflehog --version'; if it fails, run 'mise install'; then rerun.",
    );
  });

  it("refuses with a SecretScanError that names exit 127 and mise install when the scanner cannot start", async () => {
    const runner = scannerReplying(127, "", "trufflehog: not found");
    const failure = secretLines("ledger.jsonl", "text", runner, "/repo");
    await expect(failure).rejects.toThrow(SecretScanError);
    await expect(failure).rejects.toThrow(
      /could not scan ledger\.jsonl \(exit 127\).*mise install/,
    );
  });

  it("lets an unexpected rejection of the runner pass through unchanged", async () => {
    const boom = new Error("boom");
    const runner = {
      run: vi.fn(async () => {
        throw boom;
      }),
    } as unknown as Runner;
    await expect(
      secretLines("ledger.jsonl", "text", runner, "/repo"),
    ).rejects.toBe(boom);
  });
});

describe("secretLines: a findings exit with no readable finding", () => {
  it("refuses to call the file clean, naming the file, the exit code and the next step", async () => {
    const runner = scannerReplying(FINDINGS_EXIT, "not json\n");
    const failure = secretLines("ledger.jsonl", "text", runner, "/repo");
    await expect(failure).rejects.toThrow(SecretScanError);
    await expect(failure).rejects.toThrow(
      "The secret scan of ledger.jsonl exited 183 with no finding it could read, so the file is not called clean. Run 'trufflehog --version'; if it fails, run 'mise install'; then rerun.",
    );
  });

  it("leaves the scanner's output out of the message, on stdout and on stderr", async () => {
    const onStdout = ["made", "up", "stdout", "value"].join("-");
    const onStderr = ["made", "up", "stderr", "value"].join("-");
    const runner = scannerReplying(
      FINDINGS_EXIT,
      `${JSON.stringify({ Raw: onStdout })}\n`,
      onStderr,
    );
    const failure = secretLines("ledger.jsonl", "text", runner, "/repo");
    await expect(failure).rejects.toThrow(SecretScanError);
    const message = await failure.catch((error: Error) => error.message);
    expect(message).not.toContain(onStdout);
    expect(message).not.toContain(onStderr);
  });

  it("keeps the readable findings when the output also holds other lines", async () => {
    const text = 'first line\n{"key":"AKIA-VALUE"}\n';
    const stdout = `not json\n${finding("AWS", "AKIA-VALUE")}trailing text\n`;
    const runner = scannerReplying(FINDINGS_EXIT, stdout);
    expect(await secretLines("ledger.jsonl", text, runner, "/repo")).toEqual([
      { file: "ledger.jsonl", line: 2, detector: "AWS" },
    ]);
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
