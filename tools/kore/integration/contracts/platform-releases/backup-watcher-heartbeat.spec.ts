import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  freePort,
  probeStatus,
  probeWithin,
  startFakeApi,
  startWatcher,
  statusWithin,
  type FakeApi,
  type Watcher,
} from "./backup-watcher-heartbeat-support.js";

const freshTime = "2026-12-24T02:00:00Z";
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

    test("serves /readyz on the port of KORE_WATCH_PROBE_PORT", async () => {
      await waitForFirstBeat();

      expect(
        await probeStatus(watcher.probePort, "/readyz"),
        missing("/readyz", watcher.probePort),
      ).toBe(200);
    });
  },
);

describe.runIf(process.env.KORE_CONTRACT_RUN === "1")(
  "backup request watcher metrics",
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

    test("answers 200 on /metrics with the line for leads and the time of its newest success", async () => {
      api.serveFreshnessRecord({ database: "leads", time: freshTime });

      const answer = await probeWithin(
        watcher.probePort,
        "/metrics",
        200,
        startupMilliseconds,
      );

      expect(answer.status).toBe(200);
      expect(answer.body).toContain('kore_backup_expected{database="leads"} 1');
      expect(answer.body).toContain(
        `kore:backup_last_success_timestamp_seconds{database="leads"} ${Date.parse(freshTime) / 1000}`,
      );
    });

    test("answers 500 on /metrics with no numbers when the freshness read fails", async () => {
      api.failFreshnessRead();

      const answer = await probeWithin(
        watcher.probePort,
        "/metrics",
        500,
        startupMilliseconds,
      );

      expect(answer.status).toBe(500);
      expect(answer.body).not.toContain("kore_backup_expected");
      expect(answer.body).not.toContain("kore:backup_last_success");
    });

    test("ends the freshness read after 5 seconds, so the API server sees its connection close", async () => {
      api.hangFreshnessRead();

      const answer = await probeWithin(
        watcher.probePort,
        "/metrics",
        500,
        startupMilliseconds,
      );

      expect(answer.status).toBe(500);
      await vi.waitFor(() => expect(api.closedFreshnessReads()).toBe(1), {
        timeout: 2_000,
      });
    });
  },
);
