import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { decideRevertWatch } from "./revert-watch-decision.js";
import { effectiveWindowMinutes } from "./revert-watch-window.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

vi.mock("./revert-watch-window.js", () => ({
  effectiveWindowMinutes: vi.fn(),
}));

const environment = { features: { "app-delivery-revert": true } };
const app = { metadata: { name: "leads" }, spec: {} };
const bumpedAt = new Date("2026-12-18T10:00:00Z");

function minutesAfterBump(minutes: number): Date {
  return new Date(bumpedAt.getTime() + minutes * 60_000);
}

function observationAt(minutes: number) {
  return { app, bumpedAt, now: minutesAfterBump(minutes) };
}

function portsReporting(status: { synced: boolean; healthy: boolean }) {
  return {
    applicationStatus: { status: vi.fn(async () => status) },
  };
}

const synced = { synced: true, healthy: true };
const unhealthy = { synced: false, healthy: false };

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(effectiveWindowMinutes).mockReset();
  vi.mocked(effectiveWindowMinutes).mockReturnValue(15);
});

test("an app Synced and Healthy before its revert window ends is healthy", async () => {
  expect(
    await decideRevertWatch(
      environment,
      observationAt(5),
      portsReporting(synced),
    ),
  ).toMatchObject({
    action: "healthy",
    reason: expect.stringContaining("leads"),
  });
});

test("an app Synced and Healthy after its revert window ends is healthy and is not reverted", async () => {
  expect(
    await decideRevertWatch(
      environment,
      observationAt(20),
      portsReporting(synced),
    ),
  ).toMatchObject({
    action: "healthy",
    reason: expect.stringContaining("leads"),
  });
});

test("an app that is not Synced and Healthy before its revert window ends waits", async () => {
  expect(
    await decideRevertWatch(
      environment,
      observationAt(5),
      portsReporting(unhealthy),
    ),
  ).toMatchObject({
    action: "wait",
    reason: expect.stringContaining("leads"),
  });
});

test("an app that is not Synced and Healthy after its revert window ends is reverted", async () => {
  expect(
    await decideRevertWatch(
      environment,
      observationAt(20),
      portsReporting(unhealthy),
    ),
  ).toMatchObject({
    action: "revert",
    reason: expect.stringContaining("leads"),
  });
});

test("an unhealthy app is reverted at the exact minute its revert window ends", async () => {
  expect(
    await decideRevertWatch(
      environment,
      observationAt(15),
      portsReporting(unhealthy),
    ),
  ).toMatchObject({ action: "revert" });
});

test.each([
  { synced: false, healthy: true },
  { synced: true, healthy: false },
])(
  "an app reported as $synced synced and $healthy healthy is not healthy and waits before its window ends",
  async (status) => {
    expect(
      await decideRevertWatch(
        environment,
        observationAt(5),
        portsReporting(status),
      ),
    ).toMatchObject({ action: "wait" });
  },
);

test("a raised revert window of 30 minutes keeps an unhealthy app waiting at 20 minutes and reverts it at 31", async () => {
  vi.mocked(effectiveWindowMinutes).mockReturnValue(30);
  const ports = portsReporting(unhealthy);

  expect(
    await decideRevertWatch(environment, observationAt(20), ports),
  ).toMatchObject({ action: "wait" });
  expect(
    await decideRevertWatch(environment, observationAt(31), ports),
  ).toMatchObject({ action: "revert" });
  expect(effectiveWindowMinutes).toHaveBeenCalledWith(app);
});

test("the decision asks Argo CD for the status of the app it observes", async () => {
  const ports = portsReporting(synced);
  await decideRevertWatch(environment, observationAt(5), ports);
  expect(ports.applicationStatus.status).toHaveBeenCalledWith(app);
});

test("a decision is refused while the app-delivery-revert flag is off, and the reason names the flag and says it is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const ports = portsReporting(unhealthy);

  expect(
    await decideRevertWatch(environment, observationAt(20), ports),
  ).toMatchObject({
    action: "refused",
    reason: expect.stringMatching(
      /the flag app-delivery-revert is off\..*To fix:/,
    ),
  });
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-revert",
  );
  expect(ports.applicationStatus.status).not.toHaveBeenCalled();
});

test("a port failure refuses the decision, names the app, and never answers revert", async () => {
  const ports = portsReporting(unhealthy);
  ports.applicationStatus.status.mockRejectedValue(
    new Error("Argo CD unreachable"),
  );

  const decision = await decideRevertWatch(
    environment,
    observationAt(20),
    ports,
  );

  expect(decision).toMatchObject({
    action: "refused",
    reason: expect.stringContaining("leads"),
  });
  expect(decision.action).not.toBe("revert");
});

test("a revert window that effectiveWindowMinutes refuses refuses the decision and names the app", async () => {
  vi.mocked(effectiveWindowMinutes).mockImplementation(() => {
    throw new Error("the revert window of leads is 5 minutes");
  });

  const decision = await decideRevertWatch(
    environment,
    observationAt(20),
    portsReporting(unhealthy),
  );

  expect(decision).toMatchObject({
    action: "refused",
    reason: expect.stringContaining("leads"),
  });
  expect(decision.action).not.toBe("revert");
});
