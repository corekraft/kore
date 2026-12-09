import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const VALIDATE = "Validate the application's version and images";

async function validate(plan: unknown) {
  return runStep(await text(), VALIDATE, {
    env: (root) => ({ KORE: "kore-stub", APP: join(root, "app") }),
    stubs: { mise: `cat "$HOME/plan.json"` },
    setup: (root) => {
      writeFileSync(join(root, "plan.json"), JSON.stringify(plan));
    },
  });
}

describe("the app-images workflow refuses a Jib image until this commit can build one", () => {
  it("refuses a planned Jib image, names it and the fix, and writes no image list", async () => {
    const result = await validate({
      version: "1.2.3",
      migrations: true,
      images: [
        {
          name: "web",
          context: "web",
          dockerfile: "web/Dockerfile",
          carriesPlan: false,
        },
        { name: "bff", context: "bff", builder: "jib", carriesPlan: true },
      ],
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('bff declare builder "jib"');
    expect(result.stderr).toContain("cannot build Jib images yet");
    expect(result.stderr).toContain("declare a dockerfile");
    expect(existsSync(join(result.root, "app-images", "images.ndjson"))).toBe(
      false,
    );
  });

  it("passes a Dockerfile-only plan and writes each image for the build step", async () => {
    const result = await validate({
      version: "1.2.3",
      migrations: true,
      images: [
        {
          name: "api",
          context: "api",
          dockerfile: "api/Dockerfile",
          carriesPlan: true,
        },
      ],
    });
    expect(result.status).toBe(0);
    expect(
      readFileSync(join(result.root, "app-images", "images.ndjson"), "utf8"),
    ).toContain('"name":"api"');
  });
});
