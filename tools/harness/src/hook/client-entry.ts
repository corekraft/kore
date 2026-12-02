import { clientIo } from "./client-io.js";
import { clientMain } from "./client-main.js";

const output = await clientMain(process.argv.slice(2), clientIo());
process.stdout.write(output.stdout);
process.stderr.write(output.stderr);
process.exitCode = output.code;
