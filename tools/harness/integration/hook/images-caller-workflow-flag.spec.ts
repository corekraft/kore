import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeStepRoots, runStep } from "./app-images-workflow-support.js";
import { callerJobText, callerText } from "./images-caller-workflow-support.js";

afterEach(removeStepRoots);

const READ = "Read the undercurrent-images flag from the nonprod overlay";
const OVERLAY = "infra/environments/nonprod/environment.yaml";

function overlayWith(value: string): (root: string) => void {
  return (root) => {
    const path = join(root, OVERLAY);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(
      path,
      `{ "features": { "host-update-shadow": true, "undercurrent-images": ${value} } }\n`,
    );
  };
}

function readFlag(body: string, setup: (root: string) => void) {
  const result = runStep(body, READ, {
    env: (root) => ({ GITHUB_OUTPUT: join(root, "github-output") }),
    setup,
  });
  const output = (() => {
    try {
      return readFileSync(join(result.root, "github-output"), "utf8");
    } catch {
      return "";
    }
  })();
  return { ...result, output };
}

describe("the images job is gated by the undercurrent-images flag, off", () => {
  it("runs the call only when the read job reports the flag true", async () => {
    const images = callerJobText(await callerText(), "images");

    expect(images).toContain("    needs: read-flag\n");
    expect(images).toContain(
      "    if: needs.read-flag.outputs.enabled == 'true'\n",
    );
  });

  it("reads false from the nonprod overlay with the flag off, so the call is skipped and publishes nothing", async () => {
    const result = readFlag(await callerText(), overlayWith("false"));

    expect(result.status, result.stderr).toBe(0);
    expect(result.output).toBe("enabled=false\n");
  });

  it("reads true from the nonprod overlay once the flag is turned on", async () => {
    const result = readFlag(await callerText(), overlayWith("true"));

    expect(result.status, result.stderr).toBe(0);
    expect(result.output).toBe("enabled=true\n");
  });

  it("refuses an overlay with no boolean for the flag, naming the file and the key, and reads nothing", async () => {
    const result = readFlag(await callerText(), (root) => {
      const path = join(root, OVERLAY);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `{ "features": { "host-update-shadow": true } }\n`);
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("undercurrent-images");
    expect(result.stderr).toContain(OVERLAY);
    expect(result.stderr).toContain("nothing is published");
    expect(result.output).toBe("");
  });

  it("refuses a flag that is a string, not a JSON boolean", async () => {
    const result = readFlag(await callerText(), overlayWith('"false"'));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("JSON boolean");
  });
});
