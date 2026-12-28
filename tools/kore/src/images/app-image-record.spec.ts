import { expect, test } from "vitest";
import { appImageRecord } from "./app-image-record.js";

const commit = "a".repeat(40);
const frontend = `sha256:${"1".repeat(64)}`;
const bff = `sha256:${"2".repeat(64)}`;

test("a request with no frontend digest gives an entry whose components hold only the bff", () => {
  expect(
    appImageRecord("github.com/Corekraft/Undercurrent", commit, undefined, bff),
  ).toStrictEqual({
    commit,
    components: {
      bff: {
        repository: "ghcr.io/corekraft/undercurrent/bff",
        digest: bff,
      },
    },
  });
});

test("each component names its image at the lowercase ghcr repository of the source repository, with its digest", () => {
  expect(
    appImageRecord("github.com/Corekraft/Undercurrent", commit, frontend, bff),
  ).toEqual({
    commit,
    components: {
      frontend: {
        repository: "ghcr.io/corekraft/undercurrent/frontend",
        digest: frontend,
      },
      bff: {
        repository: "ghcr.io/corekraft/undercurrent/bff",
        digest: bff,
      },
    },
  });
});
