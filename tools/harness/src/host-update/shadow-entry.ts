import { ProcessRunner } from "../runtime/index.js";
import { shadowCommand } from "./shadow-command.js";

declare const __HOST_UPDATE_COMMIT__: string | undefined;

const installed =
  typeof __HOST_UPDATE_COMMIT__ === "string" && __HOST_UPDATE_COMMIT__ !== ""
    ? __HOST_UPDATE_COMMIT__
    : null;

process.exitCode = await shadowCommand(process.argv.slice(2), {
  runner: new ProcessRunner(),
  fetcher: fetch,
  now: () => new Date(),
  installed,
  write: (text) => process.stdout.write(text),
  writeError: (text) => process.stderr.write(text),
});
