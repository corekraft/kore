import { rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  CutProbe,
  validate,
} from "./agent-substrate-egress-probe-support.js";
import {
  expectCutConfig,
  expectCutsPutBack,
  expectFlagOnExceptGrantAdditions,
  expectReachesProvider,
  loadEgressFixtures,
  type EgressFixtures,
} from "./agent-substrate-egress-checks-support.js";

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_EGRESS"] === "1")(
  "the egress config of Agent Substrate, as the pinned Envoy validates it",
  () => {
    let fixtures: EgressFixtures = {
      image: "",
      off: "",
      on: "",
      grants: [],
      directory: "",
    };

    beforeAll(async () => {
      fixtures = await loadEgressFixtures();
    }, 300_000);

    afterAll(async () => {
      if (fixtures.directory) {
        await rm(fixtures.directory, { recursive: true, force: true });
      }
    });

    test("the config rendered with agent-runtime-grants on holds the listed grant and its address", () => {
      expect(fixtures.grants).toHaveLength(1);
      expect(fixtures.on).toContain(
        `"address":"${fixtures.grants[0]!.address}"`,
      );
      expect(fixtures.off).not.toContain(
        `"address":"${fixtures.grants[0]!.address}"`,
      );
    });

    test("the pinned Envoy validates the config rendered with agent-runtime-grants off", async () => {
      const checked = await validate(
        fixtures.image,
        fixtures.off,
        fixtures.directory,
      );
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);

    test("the pinned Envoy validates the config rendered with agent-runtime-grants on and one grant", async () => {
      const checked = await validate(
        fixtures.image,
        fixtures.on,
        fixtures.directory,
      );
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);

    test("the flag-on config leaves listed host config on 443 equal except five named grant additions", async () => {
      await expectFlagOnExceptGrantAdditions(fixtures.grants);
    }, 120_000);

    describe("the flag-on config with named cuts, run in the pinned Envoy", () => {
      const probe = new CutProbe();

      beforeAll(async () => {
        await probe.start(fixtures.grants);
      }, 600_000);

      afterAll(async () => {
        await probe.stop();
      });

      test("putting the cuts back gives exactly the rendered flag-on config", () => {
        expectCutsPutBack(probe.rendered);
      });

      test("the cut config holds no ext_proc filter, no grant metadata match and no SDS socket, but the test certificate files", () => {
        expectCutConfig(probe.cut, probe.rendered);
      });

      test("reaches the made-up provider on the grant host through the grant cluster", async () => {
        await expectReachesProvider(probe, fixtures.grants);
      }, 600_000);
    });
  },
);
