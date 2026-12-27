import type { Runner } from "../runtime/index.js";
import { terminalError, type TerminalError } from "./port.js";

export const HC_VERSION = "0.1.23";

const UPDATE_HINT =
  "install the pinned hc " +
  HC_VERSION +
  ' with "hc update --version ' +
  HC_VERSION +
  '" (or "hc update --from <file>" for the exact binary), then confirm with "hc --version"';

const DOC_HINT =
  "install the pinned hc " +
  HC_VERSION +
  ' as docs/operations/hc-pin.md describes, then confirm with "hc --version"';

const CANNOT_START = 127;
const TIMED_OUT = 124;

let check: Promise<TerminalError | undefined> | undefined;

export function checkHcVersion(
  runner: Runner,
): Promise<TerminalError | undefined> {
  check ??= compare(runner);
  return check;
}

async function compare(runner: Runner): Promise<TerminalError | undefined> {
  const result = await runner.run("hc", ["--version"]);
  if (result.code === TIMED_OUT) {
    check = undefined;
    return terminalError(
      "timeout",
      "hc --version did not answer in time",
      'run "hc --version" to see why it does not return, then run the command again',
    );
  }
  if (result.code === CANNOT_START) {
    return terminalError(
      "unavailable",
      "hc is not installed or not on PATH: hc --version exited with code " +
        result.code,
      DOC_HINT,
    );
  }
  if (result.code !== 0) {
    return terminalError(
      "unavailable",
      "hc --version exited with code " +
        result.code +
        ": " +
        result.stderr.trim(),
      DOC_HINT,
    );
  }
  const found = result.stdout.trim();
  if (found === "hc " + HC_VERSION) {
    return undefined;
  }
  return terminalError(
    "unavailable",
    found + " is installed, but kore pins hc " + HC_VERSION,
    UPDATE_HINT,
  );
}
