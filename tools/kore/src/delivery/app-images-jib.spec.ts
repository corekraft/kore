import { describe, expect, test, vi } from "vitest";
import { planAppImages } from "./app-images.js";

vi.mock("./app-image-visibility.js", () => ({ visibilityOf: () => ({}) }));

const PATHS: Record<string, "file" | "directory"> = {
  web: "directory",
  "web/Dockerfile": "file",
  bff: "directory",
  "bff/gradlew": "file",
  "bff/build.gradle.kts": "file",
};

const inApp = (path: string) =>
  Promise.resolve(path === "." ? "/srv/app" : `/srv/app/${path}`);

function planJib(imagesText: string, missing?: string) {
  return planAppImages({
    versionText: "1.2.3\n",
    imagesText,
    migrations: true,
    kindOf: (path) =>
      Promise.resolve(path === missing ? undefined : PATHS[path]),
    realPathOf: inApp,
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
});

describe("planAppImages checks a Jib context that is not a directory", () => {
  test("names a Jib context that is a file, and does not stat inside it", async () => {
    const images = JSON.stringify([JIB]);
    const fileContext = (path: string) => {
      if (path === "bff") {
        return Promise.resolve("file" as const);
      }
      if (path.startsWith("bff/")) {
        return Promise.reject(
          Object.assign(new Error("ENOTDIR"), { code: "ENOTDIR" }),
        );
      }
      return Promise.resolve(PATHS[path]);
    };
    await expect(
      planAppImages({
        versionText: "1.2.3\n",
        imagesText: images,
        migrations: true,
        kindOf: fileContext,
        realPathOf: inApp,
      }),
    ).rejects.toThrow(
      "images.json[0] context bff is not a directory in the app",
    );
  });
});

describe("planAppImages numbers each Jib problem by its images.json position", () => {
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
