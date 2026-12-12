import { describe, expect, test } from "vitest";
import { planAppImages, type AppImagesInput } from "./app-images.js";

const KINDS: Record<string, "file" | "directory"> = {
  ".": "directory",
  web: "directory",
  bff: "directory",
  "web/Dockerfile": "file",
  "bff/gradlew": "file",
  "bff/build.gradle.kts": "file",
};

function realPath(path: string): string | undefined {
  if (KINDS[path] === undefined) {
    return undefined;
  }
  return path === "." ? "/srv/app" : `/srv/app/${path}`;
}

function appWith(imagesText: string): AppImagesInput {
  return {
    versionText: "1.2.3",
    imagesText,
    migrations: false,
    kindOf: (path) => Promise.resolve(KINDS[path]),
    realPathOf: (path) => Promise.resolve(realPath(path)),
  };
}

describe("planAppImages keeps a public visibility on each image it plans", () => {
  test("plans a Dockerfile image and a Jib image that declare public with visibility public", async () => {
    const images = JSON.stringify([
      {
        name: "frontend",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
        visibility: "public",
      },
      {
        name: "bff",
        context: "bff",
        builder: "jib",
        carriesPlan: false,
        visibility: "public",
      },
    ]);
    await expect(planAppImages(appWith(images))).resolves.toEqual({
      version: "1.2.3",
      migrations: false,
      images: [
        {
          name: "frontend",
          context: "web",
          dockerfile: "web/Dockerfile",
          carriesPlan: false,
          visibility: "public",
        },
        {
          name: "bff",
          context: "bff",
          builder: "jib",
          carriesPlan: false,
          visibility: "public",
        },
      ],
    });
  });
});

describe("planAppImages refuses a visibility other than public, naming the file and the image", () => {
  test.each(["private", "Public", ""])(
    "refuses the visibility %j and says what to set",
    async (visibility) => {
      const images = JSON.stringify([
        {
          name: "frontend",
          context: "web",
          dockerfile: "web/Dockerfile",
          carriesPlan: false,
          visibility,
        },
      ]);
      await expect(planAppImages(appWith(images))).rejects.toThrow(
        `images.json[0] image "frontend" visibility ${JSON.stringify(visibility)} is not supported; set it to "public", or remove it to keep the image private`,
      );
    },
  );
});
