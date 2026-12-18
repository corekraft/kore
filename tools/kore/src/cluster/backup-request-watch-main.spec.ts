import { expect, test } from "vitest";
import {
  type StopSource,
  watchRequestsUntilStopped,
} from "./backup-request-watch-main.js";

function recordingSignals(): StopSource & { events: string[] } {
  const events: string[] = [];
  return {
    events,
    once: (event) => {
      events.push(event);
    },
  };
}

test("listens for SIGTERM and SIGINT before it starts watching", async () => {
  const source = recordingSignals();

  await expect(watchRequestsUntilStopped({}, source)).rejects.toThrow();

  expect(source.events).toEqual(["SIGTERM", "SIGINT"]);
});

test("refuses to start outside the cluster, and names the watcher and the fix", async () => {
  await expect(
    watchRequestsUntilStopped({}, recordingSignals()),
  ).rejects.toThrow(
    "KUBERNETES_SERVICE_HOST is not set, so the request watcher cannot reach the API server: run the request watcher in a pod of the cluster, because Kubernetes sets that variable in every pod",
  );
});
