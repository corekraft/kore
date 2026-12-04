import { expect, test } from "vitest";
import {
  changedSources,
  releasePins,
  type ChangeSource,
} from "./rollout-backup-gate-pins.js";
import { release, type Pins } from "./rollout-backup-gate-support.js";

test.each<[ChangeSource, Partial<Pins>]>([
  ["cloudnative-pg", { cloudnativePg: "0.30.0" }],
  ["postgresql-composition", { composition: "0.0.0-ccc333" }],
  ["openbao", { openbaoChart: "0.31.0" }],
  ["openbao", { openbaoImage: "2.8.0@sha256:new" }],
  ["openbao", { openbaoValues: "2.8.0@sha256:new" }],
  ["openbao", { openbaoMirror: "2.8.0@sha256:new" }],
  ["k3s", { k3s: "v1.38.0+k3s1" }],
])("a change to %s in the release is named as changed", (source, change) => {
  expect(
    changedSources(releasePins(release()), releasePins(release(change))),
  ).toEqual([source]);
});

test("an unrelated chart change in the lock is not a change the gate watches", () => {
  expect(
    changedSources(
      releasePins(release()),
      releasePins(release({ unrelated: "0.0.0-ddd444" })),
    ),
  ).toEqual([]);
});

test("a value that cannot be read on either side counts as changed", () => {
  expect(
    changedSources(
      releasePins(release()),
      releasePins({ ...release(), platformChartsLock: "not json" }),
    ),
  ).toEqual(["postgresql-composition"]);
  expect(
    changedSources(
      releasePins({ ...release(), k3sDefaults: undefined }),
      releasePins(release()),
    ),
  ).toEqual(["k3s"]);
});

test("an unknown BEFORE is every source changed, read from nothing", () => {
  expect(changedSources(undefined, releasePins(release()))).toEqual([
    "cloudnative-pg",
    "postgresql-composition",
    "openbao",
    "k3s",
  ]);
});

test("the release pins are read from the lock entry, the chart and image pins, both values files and the k3s pin", () => {
  expect(releasePins(release())).toEqual({
    "cloudnative-pg": "0.29.1",
    "postgresql-composition": "0.0.0-aaa111",
    openbao: JSON.stringify([
      "0.30.8",
      "2.7.3@sha256:old",
      "2.7.3@sha256:old",
      "2.7.3@sha256:old",
    ]),
    k3s: "v1.37.2+k3s1",
  });
});
