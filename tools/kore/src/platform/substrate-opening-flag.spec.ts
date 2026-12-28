import { describe, expect, test } from "vitest";
import {
  closeKilledWindowOnUp,
  startAgentSubstrateOnUp,
} from "./substrate-up.js";
import {
  fakeCluster,
  fixedClock,
  upRepository,
} from "./substrate-up-support.js";
import { substrateSetupOwner } from "./substrate-start.js";

const withoutOpening = {
  "agent-substrate": true,
  "agent-runtime-service": true,
  "local-substrate-opening": false,
};

describe("startAgentSubstrateOnUp with local-substrate-opening off", () => {
  test("opens nothing: it reads no cluster, writes no store state, and creates no global owner account", async () => {
    const cluster = fakeCluster();
    const owners = [...cluster.state.owners];

    await startAgentSubstrateOnUp(
      upRepository("local", withoutOpening),
      cluster.runner,
      { files: cluster.files, clock: fixedClock },
    );

    expect(cluster.calls).toEqual([]);
    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(owners);
  });
});

describe("closeKilledWindowOnUp with local-substrate-opening off", () => {
  test("still closes a window left open: the store closes and the global owner account is the closed one", async () => {
    const cluster = fakeCluster({
      owners: [substrateSetupOwner],
      storeWrites: true,
    });

    await closeKilledWindowOnUp(
      upRepository("local", withoutOpening),
      cluster.runner,
      { files: cluster.files },
    );

    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(["kore-no-bootstrap-owner"]);
  });
});
