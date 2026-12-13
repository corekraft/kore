import { beforeEach, describe, expect, test, vi } from "vitest";
import { visibilityOf } from "./app-image-visibility.js";
import { planAppImages, type AppImagesInput } from "./app-images.js";

vi.mock("./app-image-visibility.js", () => ({ visibilityOf: vi.fn() }));

const KINDS: Record<string, "file" | "directory"> = {
  ".": "directory",
  web: "directory",
  "web/Dockerfile": "file",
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

const IMAGES = JSON.stringify([
  {
    name: "frontend",
    context: "web",
    dockerfile: "web/Dockerfile",
    carriesPlan: false,
    visibility: "public",
  },
  {
    name: "admin",
    context: "web",
    dockerfile: "web/Dockerfile",
    carriesPlan: false,
  },
]);

beforeEach(() => {
  vi.mocked(visibilityOf).mockReset();
  vi.mocked(visibilityOf).mockReturnValue({});
});

describe("planAppImages plans each image with the visibility its helper returns", () => {
  test("carries public onto the image whose helper returns it, and no visibility onto the other", async () => {
    vi.mocked(visibilityOf).mockImplementation((visibility) =>
      visibility === "public" ? { visibility: "public" } : {},
    );
    await expect(planAppImages(appWith(IMAGES))).resolves.toEqual({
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
          name: "admin",
          context: "web",
          dockerfile: "web/Dockerfile",
          carriesPlan: false,
        },
      ],
    });
    expect(visibilityOf).toHaveBeenCalledWith(
      "public",
      "frontend",
      "images.json[0]",
      expect.any(Array),
    );
  });
});

describe("planAppImages refuses an image whose visibility helper reports a problem", () => {
  test("refuses the plan and names the problem the helper reports, at the image's place", async () => {
    vi.mocked(visibilityOf).mockImplementation(
      (_visibility, _name, at, problems) => {
        problems.push(`${at} refused by the visibility helper`);
        return {};
      },
    );
    await expect(planAppImages(appWith(IMAGES))).rejects.toThrow(
      "images.json[0] refused by the visibility helper",
    );
  });
});
