import { describe, expect, test } from "vitest";
import { visibilityOf } from "./app-image-visibility.js";

describe("visibilityOf keeps a declared public visibility", () => {
  test("returns visibility public and adds no problem for an image that declares it", () => {
    const problems: string[] = [];
    expect(
      visibilityOf("public", "frontend", "images.json[0]", problems),
    ).toEqual({ visibility: "public" });
    expect(problems).toEqual([]);
  });

  test("returns no visibility and adds no problem for an image that declares none, so it stays private", () => {
    const problems: string[] = [];
    expect(visibilityOf(undefined, "api", "images.json[1]", problems)).toEqual(
      {},
    );
    expect(problems).toEqual([]);
  });
});

describe("visibilityOf refuses any other value, naming the file, the image and the only value", () => {
  test.each([
    ["the word private", "private"],
    ["a capitalised Public", "Public"],
    ["a boolean", true],
    ["an empty string", ""],
  ])("refuses %s and names the image", (_case, visibility) => {
    const problems: string[] = [];
    expect(
      visibilityOf(visibility, "frontend", "images.json[0]", problems),
    ).toEqual({});
    expect(problems).toEqual([
      `images.json[0] image "frontend" visibility ${JSON.stringify(visibility)} is not supported; set it to "public", or remove it to keep the image private`,
    ]);
  });

  test("names the file and index, and no image, when the name is not a string", () => {
    const problems: string[] = [];
    visibilityOf("public ", 7, "images.json[2]", problems);
    expect(problems).toEqual([
      'images.json[2] visibility "public " is not supported; set it to "public", or remove it to keep the image private',
    ]);
  });
});
