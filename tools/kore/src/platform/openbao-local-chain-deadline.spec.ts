import { describe, expect, test } from "vitest";
import { RecordingRunner } from "../runtime/index.js";
import {
  chainCallDeadlineMs,
  withCallDeadline,
} from "./openbao-local-chain-deadline.js";

function recordingRunner(): RecordingRunner {
  return new RecordingRunner();
}

describe("withCallDeadline: the time limit of a kubectl or tofu call", () => {
  test("gives a kubectl call the chain's time limit when the caller sets none", async () => {
    const inner = recordingRunner();

    await withCallDeadline(inner).run("kubectl", ["get", "namespace", "x"]);

    expect(inner.calls[0]?.options?.timeoutMs).toBe(chainCallDeadlineMs);
  });

  test("gives a tofu call the chain's time limit when the caller sets none", async () => {
    const inner = recordingRunner();

    await withCallDeadline(inner).run("tofu", ["apply"]);

    expect(inner.calls[0]?.options?.timeoutMs).toBe(chainCallDeadlineMs);
  });

  test("keeps a shorter time limit that the caller set", async () => {
    const inner = recordingRunner();

    await withCallDeadline(inner).run("kubectl", ["get", "pods"], {
      timeoutMs: 5_000,
    });

    expect(inner.calls[0]?.options?.timeoutMs).toBe(5_000);
  });

  test("caps a longer time limit that the caller set at the chain's limit", async () => {
    const inner = recordingRunner();

    await withCallDeadline(inner).run("kubectl", ["get", "pods"], {
      timeoutMs: chainCallDeadlineMs * 4,
    });

    expect(inner.calls[0]?.options?.timeoutMs).toBe(chainCallDeadlineMs);
  });

  test("keeps the other options of the call, such as the signal that stops it", async () => {
    const inner = recordingRunner();
    const signal = new AbortController().signal;

    await withCallDeadline(inner).run("kubectl", ["get", "pods"], {
      signal,
      capture: true,
    });

    expect(inner.calls[0]?.options).toEqual({
      signal,
      capture: true,
      timeoutMs: chainCallDeadlineMs,
    });
  });

  test("passes the answer of the inner runner back unchanged", async () => {
    const inner = new RecordingRunner([
      { stdout: "kore-local", stderr: "", code: 0 },
    ]);

    const result = await withCallDeadline(inner).run("kubectl", [
      "config",
      "current-context",
    ]);

    expect(result.stdout).toBe("kore-local");
  });
});

describe("withCallDeadline: the calls it leaves without a time limit", () => {
  test("leaves a port-forward without a time limit, because it runs until it is stopped", async () => {
    const inner = recordingRunner();

    await withCallDeadline(inner).run("kubectl", [
      "--context",
      "kore-local",
      "port-forward",
      "service/openbao",
      "8200:8200",
    ]);

    expect(inner.calls[0]?.options?.timeoutMs).toBeUndefined();
  });

  test("leaves a helm call to its own --timeout, and sets no time limit of its own", async () => {
    const inner = recordingRunner();

    await withCallDeadline(inner).run("helm", ["upgrade", "openbao"]);

    expect(inner.calls[0]?.options?.timeoutMs).toBeUndefined();
  });
});
