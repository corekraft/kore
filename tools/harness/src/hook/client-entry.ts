// The hook client's entry (#2354), built as skills/bin/hook-client.mjs: runs one hook call through the
// resident server or the bundle, writes its output and exits with its code. Wiring only.
import { clientIo } from "./client-io.js";
import { clientMain } from "./client-main.js";

const output = await clientMain(process.argv.slice(2), clientIo());
process.stdout.write(output.stdout);
process.stderr.write(output.stderr);
process.exitCode = output.code;
