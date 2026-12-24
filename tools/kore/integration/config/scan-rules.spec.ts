import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const RULES = "tools/image-secret-scan/rules.yaml";

test("each secret scan uses the same rules: the rule-file script prints the path of the repository's rule file", async () => {
  const { root } = await loadRepository("local");
  const result = spawnSync(
    "bash",
    [join(root, "tools/kore/scripts/secret-rules.sh")],
    {
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `${join(root, RULES)}\n`);
});

test("a repository with no rule file refuses to scan, naming the path and the fix", async () => {
  const { root } = await loadRepository("local");
  const dir = await mkdtemp(join(tmpdir(), "secret-rules-"));
  await mkdir(join(dir, "tools/kore/scripts"), { recursive: true });
  const script = join(dir, "tools/kore/scripts/secret-rules.sh");
  await copyFile(join(root, "tools/kore/scripts/secret-rules.sh"), script);
  const result = spawnSync("bash", [script], { encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.equal(
    result.stderr,
    `The secret scan has no rule file at ${join(dir, RULES)}, so nothing is scanned. Restore it with git checkout -- ${RULES}, then rerun the scan.\n`,
  );
});
