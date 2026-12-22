import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

export const KATA_CTL = `#!/bin/sh
echo "kata-ctl $*" >> "$FAKE_LOG"
[ -z "$FAKE_INIT_FAILS" ] || { echo "Error: new template vm" >&2; exit 1; }
memory=\${*##*--memory-mib }
mkdir -p "$FAKE_POOL/vm-$memory" && : > "$FAKE_POOL/vm-$memory/state"
`;

export async function packTools(dir: string, script = KATA_CTL) {
  await fs.mkdir(join(dir, "pack/opt/kata/bin"), { recursive: true });
  await fs.writeFile(join(dir, "pack/opt/kata/bin/kata-ctl"), script, {
    mode: 0o755,
  });
  const tarball = join(dir, "tools.tar.zst");
  const member = "./opt/kata/bin/kata-ctl";
  const pack = ["--zstd", "-cf", tarball, "-C", join(dir, "pack"), member];
  await promisify(execFile)("tar", pack);
  const sha256 = createHash("sha256").update(await fs.readFile(tarball));
  return { url: `file://${tarball}`, sha256: sha256.digest("hex") };
}
