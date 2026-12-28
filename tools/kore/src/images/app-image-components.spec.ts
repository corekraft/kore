import { expect, test } from "vitest";
import {
  componentRefusal,
  type RecordComponents,
} from "./app-image-components.js";
import type { AppImageService } from "./app-image-lock.js";

const service = "undercurrent";
const recordFile = "/repo/services/undercurrent.yaml";
const digest = `sha256:${"b".repeat(64)}`;
const commit = "a".repeat(40);

const bff = {
  repository: "ghcr.io/corekraft/undercurrent/bff",
  digest,
};
const frontend = {
  repository: "ghcr.io/corekraft/undercurrent/frontend",
  digest,
};

const declaresFrontend: RecordComponents = {
  file: recordFile,
  declaresFrontend: true,
};
const namesBffOnly: RecordComponents = {
  file: recordFile,
  declaresFrontend: false,
};

test("refuses an entry with no frontend for a record that declares a frontend, naming the record file and the rerun with --source", () => {
  const entry: AppImageService = { commit, components: { bff } };

  expect(componentRefusal(service, declaresFrontend, entry)).toBe(
    `app image lock of ${service} has no frontend digest, but its Service record ${recordFile} needs a frontend, because it has no spec.components block or names frontend in it. To fix: if the service has no frontend, name only bff in spec.components in ${recordFile}, then rerun images lock with --source <folder>; if it has one, rerun images lock with --source <folder> and the frontend digest the platform workflow pushed`,
  );
});

test("refuses a frontend digest for a record that names bff and no frontend, naming the record file and the rerun with --source", () => {
  const entry: AppImageService = { commit, components: { bff, frontend } };

  expect(componentRefusal(service, namesBffOnly, entry)).toBe(
    `app image lock of ${service} has a frontend digest, but its Service record ${recordFile} names bff and no frontend. To fix: remove --frontend and rerun images lock with --source <folder>; or, if the service has a frontend, add frontend to spec.components in ${recordFile} first`,
  );
});

test("passes an entry whose frontend matches what its record declares, with no refusal", () => {
  const withFrontend: AppImageService = {
    commit,
    components: { bff, frontend },
  };
  const bffOnly: AppImageService = { commit, components: { bff } };

  expect(componentRefusal(service, declaresFrontend, withFrontend)).toBe(
    undefined,
  );
  expect(componentRefusal(service, namesBffOnly, bffOnly)).toBe(undefined);
});
