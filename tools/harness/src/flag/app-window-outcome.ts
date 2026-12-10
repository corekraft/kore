import type { AppWindowInput } from "./app-window-writer.js";
import type { AppFlagWindows } from "./app-windows.js";
import { FlagError } from "./overlay.js";

export interface OutcomePorts {
  windows: AppFlagWindows;
  recordWindow: (input: AppWindowInput) => Promise<string>;
}

export async function recordWindowOutcome(
  ports: OutcomePorts,
  input: AppWindowInput,
): Promise<string> {
  const { flag, environment, digest, result, window } = input;
  const recorded = (await ports.windows.list(flag, environment)).find(
    (w) =>
      Date.parse(w.start) === window.start.getTime() &&
      Date.parse(w.end) === window.end.getTime(),
  );
  if (recorded === undefined) {
    return ports.recordWindow(input);
  }
  if (recorded.result === result && recorded.digest === digest) {
    return recorded.path;
  }
  throw new FlagError(
    `${recorded.path} already holds the app flag window for ${flag} in ${environment} from ${window.start.toISOString()} to ${window.end.toISOString()} with result ${recorded.result} at ${recorded.digest}; a window is recorded once, so this write is refused and the record is unchanged. Record a window with its own start and end.`,
  );
}
