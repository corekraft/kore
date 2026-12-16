import { describe, expect, it } from "vitest";
import {
  jobIds,
  jobText,
  permissionsOf,
  text,
} from "./app-images-workflow-support.js";

const BUILD_COMMANDS = [
  "docker buildx build",
  "docker buildx create",
  "gradlew",
  "jibDockerBuild",
];

function buildCommandsIn(body: string): string[] {
  return jobText(body, "sign")
    .split("\n")
    .filter((line) => BUILD_COMMANDS.some((command) => line.includes(command)));
}

describe("sign runs no build of the application", () => {
  it.each(BUILD_COMMANDS)("the sign job text has no %s", async (command) => {
    expect(jobText(await text(), "sign")).not.toContain(command);
  });

  it("the check refuses a sign job that builds", async () => {
    const body = await text();
    expect(buildCommandsIn(body)).toEqual([]);
    const built = `${body}      - name: Build the application\n        run: docker buildx build .\n`;
    expect(buildCommandsIn(built)).toHaveLength(1);
  });
});

describe("only sign holds the signing scopes", () => {
  it("no job other than sign and base holds id-token, and no job other than sign holds packages write", async () => {
    const body = await text();
    for (const id of jobIds(body).filter(
      (job) => job !== "sign" && job !== "base",
    )) {
      expect(
        permissionsOf(jobText(body, id)).filter((scope) =>
          /^(id-token|packages)/.test(scope),
        ),
      ).toEqual([]);
    }
  });
});
