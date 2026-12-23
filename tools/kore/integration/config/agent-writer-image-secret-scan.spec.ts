import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

test("the agent-writer image workflow scans the saved image file with the image secret scan too, before the push", async () => {
  const workflow = await readFile(
    join(await findRoot(), ".github/workflows/agent-writer-image.yml"),
    "utf8",
  );
  const steps = workflow.split(/^ {6}- name: /m).slice(1);
  const at = (fragment: string): number =>
    steps.findIndex((step) => step.includes(fragment));
  const scan = at("tools/image-secret-scan/cli.py");

  expect(workflow).toContain(
    "install_args: cosign trufflehog python@3.13.5\n",
  );
  expect(scan).toBeGreaterThan(at("docker save"));
  expect(scan).toBeLessThan(at("docker push"));
  for (const argument of [
    '--scanner "$(mise which trufflehog)"',
    "--accepted images/agent-writer/image-secret-scan-accepted.json",
    'agent-writer="$RUNNER_TEMP/layer-scan/image.tar"',
  ]) {
    expect(steps[scan]).toContain(argument);
  }
});
