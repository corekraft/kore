import { describe, expect, test } from "vitest";
import { planAppImages } from "./app-images.js";

const PATHS: Record<string, "file" | "directory"> = {
  web: "directory",
  "web/Dockerfile": "file",
  bff: "directory",
  "bff/gradlew": "file",
  "bff/build.gradle.kts": "file",
};

function planJib(imagesText: string, missing?: string) {
  return planAppImages({
    versionText: "1.2.3\n",
    imagesText,
    migrations: true,
    kindOf: (path) =>
      Promise.resolve(path === missing ? undefined : PATHS[path]),
  });
}

const JIB = { name: "bff", context: "bff", builder: "jib", carriesPlan: true };

describe("planAppImages refuses a Jib entry it cannot read, naming the fix", () => {
  test("refuses an entry with both builder and dockerfile", async () => {
    const images = JSON.stringify([{ ...JIB, dockerfile: "bff/Dockerfile" }]);
    await expect(planJib(images)).rejects.toThrow(
      'images.json[0] has both builder and dockerfile; remove one: builder "jib" for a Jib image, or dockerfile for a Dockerfile image',
    );
  });

  test("refuses a builder other than jib, naming the one builder that is supported", async () => {
    const images = JSON.stringify([{ ...JIB, builder: "gradle" }]);
    await expect(planJib(images)).rejects.toThrow(
      'images.json[0] builder "gradle" is not supported; the only builder is "jib"',
    );
  });

  test("refuses an entry with neither a dockerfile nor a builder", async () => {
    const images = JSON.stringify([
      { name: "bff", context: "bff", carriesPlan: true },
    ]);
    await expect(planJib(images)).rejects.toThrow(
      'images.json[0] needs a dockerfile, or builder "jib" for a Jib image',
    );
  });

  test.each([
    ["gradlew", "bff/gradlew"],
    ["build.gradle.kts", "bff/build.gradle.kts"],
  ])(
    "refuses a Jib context with no %s, naming the entry and the files it needs",
    async (file, missing) => {
      const images = JSON.stringify([JIB]);
      await expect(planJib(images, missing)).rejects.toThrow(
        `images.json[0] context bff has no ${file}; a Jib image needs gradlew and build.gradle.kts in its context`,
      );
    },
  );

  test("names the position in images.json of a Jib entry that follows a refused entry", async () => {
    const images = JSON.stringify([
      {
        name: "Bad Name",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      JIB,
    ]);
    await expect(planJib(images, "bff/gradlew")).rejects.toThrow(
      "images.json[1] context bff has no gradlew",
    );
  });

  test("names the index of a Jib entry that follows a Dockerfile entry", async () => {
    const images = JSON.stringify([
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      JIB,
    ]);
    await expect(planJib(images, "bff/gradlew")).rejects.toThrow(
      "images.json[1] context bff has no gradlew",
    );
  });
});
