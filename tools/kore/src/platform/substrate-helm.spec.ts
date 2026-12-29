import { describe, expect, test } from "vitest";
import { catalogComponent } from "./substrate-apply.js";
import { upgradeWithValues } from "./substrate-helm.js";
import { substrateRelease } from "./substrate-settings.js";
import { fakeCluster, upRepository } from "./substrate-up-support.js";
import type { WatchRuns } from "./substrate-watch.js";

const path = "/repo/.kore/tmp/substrate-release.json";
const openValues = JSON.stringify({
  store: { substrateWrites: true },
  apiServer: {
    bootstrapOwners: [
      "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup",
    ],
  },
});

describe("upgradeWithValues without a watch", () => {
  test("upgrades the release with the values file it was given, and the store takes them", async () => {
    const cluster = fakeCluster({ storeWrites: false });
    const repository = upRepository("local");
    cluster.files.write(path, openValues);

    await upgradeWithValues(
      repository,
      cluster.runner,
      catalogComponent(repository, substrateRelease),
      { path, text: openValues, current: false },
      undefined,
    );

    expect(cluster.state.storeWrites).toBe(true);
    expect(
      cluster.calls.some((call) => call.includes(`--values ${path}`)),
    ).toBe(true);
  });
});

describe("upgradeWithValues with a watch", () => {
  test("runs the upgrade inside the watch, for the release's own component", async () => {
    const cluster = fakeCluster({ storeWrites: false });
    const repository = upRepository("local");
    const watched: string[] = [];
    const watch: WatchRuns = (component, run) => {
      watched.push(component.name);
      return run(cluster.runner);
    };
    cluster.files.write(path, openValues);

    await upgradeWithValues(
      repository,
      cluster.runner,
      catalogComponent(repository, substrateRelease),
      { path, text: openValues, current: false },
      watch,
    );

    expect(watched).toEqual([substrateRelease]);
    expect(cluster.state.storeWrites).toBe(true);
  });
});
