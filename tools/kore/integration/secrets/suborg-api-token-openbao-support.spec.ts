import { expect, test, vi } from "vitest";
import {
  healthTimeoutError,
  rootToken,
  stopAfterFailure,
} from "./suborg-api-token-openbao-support.js";

const containerId = "0f3c9a1b7d2e";

function containerWith(logs: string, stopFailure?: string) {
  return {
    logs: vi.fn(async (_id: string) => logs),
    stop: vi.fn(async (_id: string) => {
      if (stopFailure !== undefined) {
        throw new Error(stopFailure);
      }
    }),
  };
}

test("reads the container logs, then stops the container, and gives back the start error with the logs in it", async () => {
  const container = containerWith("server started on 0.0.0.0:8200");
  const error = await stopAfterFailure(
    containerId,
    new Error("The scratch OpenBao refused to mount kore-suborgs."),
    container,
  );
  expect(container.stop).toHaveBeenCalledWith(containerId);
  const [logsRead] = container.logs.mock.invocationCallOrder;
  const [stopped] = container.stop.mock.invocationCallOrder;
  expect(logsRead).toBeLessThan(stopped ?? 0);
  expect(error.message).toContain(
    "The scratch OpenBao refused to mount kore-suborgs.",
  );
  expect(error.message).toContain("server started on 0.0.0.0:8200");
});

test("keeps the root token out of the logs that it puts in the error", async () => {
  const container = containerWith(`Root Token: ${rootToken}`);
  const error = await stopAfterFailure(
    containerId,
    new Error("health check timed out"),
    container,
  );
  expect(error.message).not.toContain(rootToken);
});

test("the health timeout error tells the reader to read the container logs in that error, and the error holds them", async () => {
  const container = containerWith("server started on 0.0.0.0:8200");
  const error = await stopAfterFailure(
    containerId,
    healthTimeoutError(),
    container,
  );
  expect(error.message).toContain(
    "Read the container logs in this error, then retry.",
  );
  expect(error.message).toContain("server started on 0.0.0.0:8200");
  expect(error.message).not.toContain("docker logs");
});

test("names the container to stop by its id when the stop fails too", async () => {
  const container = containerWith("", "docker: no such container");
  const error = await stopAfterFailure(
    containerId,
    new Error("health check timed out"),
    container,
  );
  expect(error.message).toContain("health check timed out");
  expect(error.message).toContain(`docker stop ${containerId}`);
});
