import { expect, test } from "vitest";
import type { ApplicationImage } from "../config/index.js";
import { mergeApplicationImages } from "./golden-path-delivery-app-policy.js";

const digest = (c: string) => `sha256:${c.repeat(64)}`;
const frontend = digest("1");
const bff = digest("2");
const other = digest("3");
const undercurrentFile = "infra/environments/local/services/undercurrent.json";
const undercurrent: ApplicationImage = {
  service: "undercurrent",
  file: undercurrentFile,
  repository: "github.com/corekraft/undercurrent",
  digests: [frontend, bff],
};
const alpha: ApplicationImage = {
  service: "alpha",
  file: "infra/environments/local/services/alpha.json",
  repository: "github.com/corekraft/alpha",
  digests: [other],
};

test("gives a locked service with no release entry one entry that holds its source repository and both digests", () => {
  expect(mergeApplicationImages([], [undercurrent])).toEqual([undercurrent]);
});

test("keeps a service's release entry and adds only the locked digests it lacks, each digest once", () => {
  const release: ApplicationImage = {
    ...undercurrent,
    digests: [frontend],
  };
  expect(mergeApplicationImages([release], [undercurrent])).toEqual([
    { ...release, digests: [frontend, bff] },
  ]);
});

test("keeps the entries of other services in their order, before the locked entries", () => {
  expect(mergeApplicationImages([alpha], [undercurrent])).toEqual([
    alpha,
    undercurrent,
  ]);
});

test("returns the list as it was when the lock names no service", () => {
  expect(mergeApplicationImages([alpha], [])).toEqual([alpha]);
});

test("leaves the list it was given unchanged", () => {
  const current = [alpha];
  mergeApplicationImages(current, [undercurrent]);
  expect(current).toEqual([alpha]);
});
