import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  freePort,
  probeStatus,
  startFakeApi,
  startWatcher,
  statusWithin,
  type FakeApi,
  type Watcher,
} from "./backup-watcher-heartbeat-support.js";

const readyAgeLimitSeconds = 120;
const liveAgeLimitSeconds = 300;
const startupMilliseconds = 10_000;
const afterLimitMilliseconds = 1_000;

function missing(path: string, port: number): string {
  return `GET ${path} on port ${port} did not answer as the request for the backup watcher heartbeat asks: the watcher program tools/kore/src/cluster/backup-request-watch-main.ts must serve ${path} on the port of KORE_WATCH_PROBE_PORT`;
}

describe.runIf(process.env.KORE_CONTRACT_RUN === "1")(
  "backup request watcher heartbeat",
  () => {
    let api: FakeApi;
    let watcher: Watcher;

    beforeEach(async () => {
      api = await startFakeApi();
      watcher = startWatcher(api.port, await freePort());
    });

    afterEach(async () => {
      await watcher.stop();
      await api.close();
    });

    async function expectBoth(ready: number, live: number): Promise<void> {
      const { probePort } = watcher;
      expect(
        await statusWithin(probePort, "/readyz", ready, afterLimitMilliseconds),
        missing("/readyz", probePort),
      ).toBe(ready);
      expect(
        await statusWithin(probePort, "/livez", live, afterLimitMilliseconds),
        missing("/livez", probePort),
      ).toBe(live);
    }

    async function waitForFirstBeat(): Promise<void> {
      const { probePort } = watcher;
      expect(
        await statusWithin(probePort, "/readyz", 200, startupMilliseconds),
        missing("/readyz", probePort),
      ).toBe(200);
    }

    test("answers 200 on /readyz and /livez after a beat", async () => {
      await waitForFirstBeat();

      await expectBoth(200, 200);
    });

    test("answers 503 on /readyz and 200 on /livez when the last beat is older than 120 seconds", async () => {
      api.hold();
      await waitForFirstBeat();

      watcher.advanceClock((readyAgeLimitSeconds + 1) * 1000);

      await expectBoth(503, 200);
    });

    test("answers 503 on /livez when the last beat is older than 300 seconds", async () => {
      api.hold();
      await waitForFirstBeat();

      watcher.advanceClock((liveAgeLimitSeconds + 1) * 1000);

      await expectBoth(503, 503);
    });

    test("answers 200 on /readyz and /livez again after a new beat", async () => {
      api.hold();
      await waitForFirstBeat();
      watcher.advanceClock((liveAgeLimitSeconds + 1) * 1000);
      await expectBoth(503, 503);

      api.release();

      await expectBoth(200, 200);
    });

    test("serves the probes on the port of KORE_WATCH_PROBE_PORT", async () => {
      await waitForFirstBeat();

      expect(
        await probeStatus(watcher.probePort, "/readyz"),
        missing("/readyz", watcher.probePort),
      ).toBe(200);
    });
  },
);
