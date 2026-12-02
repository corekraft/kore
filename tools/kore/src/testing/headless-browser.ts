import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";

export const pinnedBrowserImage =
  "mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579";

export interface HeadlessBrowserRun {
  image: string;
  program: string;
  secrets?: readonly string[];
}

export async function runHeadlessBrowser(
  runner: Runner,
  run: HeadlessBrowserRun,
): Promise<unknown> {
  const { stdout } = await withSecretsRedacted(run.secrets ?? [], () =>
    runner.run(
      "docker",
      [
        "run",
        "--rm",
        "--interactive",
        "--network",
        "host",
        "--ipc",
        "host",
        "--init",
        run.image,
        "node",
        "-",
      ],
      { capture: true, input: run.program },
    ),
  );
  const lastLine = stdout.trim().split("\n").at(-1) ?? "";
  try {
    return JSON.parse(lastLine) as unknown;
  } catch {
    throw new Error(
      "the headless browser printed no JSON result as its last line; rerun the check, and if it repeats, read the browser's own output in the container",
    );
  }
}
