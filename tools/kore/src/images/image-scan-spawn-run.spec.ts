import { expect, test } from "vitest";
import { runImageScan } from "./image-scan-run.js";
import { resultOfSpawn } from "./image-scan-spawn.js";
import { fakeDeps, runArgs } from "./image-scan.fixtures.js";

const broken = "docker:ghcr.io/corekraft/kore/broken:v1.0.0";

test("a command over its output limit fails only its target, and the other scans run", () => {
  const deps = fakeDeps({});
  const run = deps.run.bind(deps);
  deps.run = (command, args, options) => {
    if (args.includes(broken)) {
      return resultOfSpawn(
        command,
        {
          status: null,
          stdout: null,
          stderr: null,
          error: Object.assign(new Error("maxBuffer"), { code: "ENOBUFS" }),
        },
        0,
      );
    }
    return run(command, args, options);
  };
  const { publicLines } = runImageScan(
    [...runArgs, "--target", "broken=ghcr.io/corekraft/kore/broken:v1.0.0"],
    deps,
  );
  expect(publicLines).toContain("broken: scan failed: scan incomplete");
  expect(publicLines).toContain("reference: scan ran");
});
