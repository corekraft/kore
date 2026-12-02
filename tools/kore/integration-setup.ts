import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (process.env.KORE_HOST_ROOT === undefined) {
  const host = mkdtempSync(join(tmpdir(), "kore-integration-host-"));
  process.env.KORE_HOST_ROOT = host;
  process.on("exit", () => rmSync(host, { recursive: true, force: true }));
}
