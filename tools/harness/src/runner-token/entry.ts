import { chmod } from "node:fs/promises";
import { createServer } from "node:net";
import { nodeFileSystem } from "../runtime/index.js";
import { runnerTokenCommand } from "./command.js";

process.exitCode = await runnerTokenCommand(process.argv.slice(2), {
  env: process.env,
  fs: nodeFileSystem,
  fetch,
  createServer: (listener) => createServer(listener),
  chmod,
  write: (text) => process.stdout.write(text),
  writeError: (text) => process.stderr.write(text),
});
