import { expect, test, vi } from "vitest";
import {
  CERT_END_DATE,
  CERT_NAMES,
  kubectlList,
  tlsSecret,
} from "../testing/index.js";
import { RecordingRunner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import type { ParsedArgs } from "./flags.js";
import { certificateCommand } from "./commands-secrets-certificate.js";
import { print } from "./output.js";

vi.mock("./output.js");

function contextWith(
  flags: Record<string, string | true>,
  runner: RecordingRunner,
  features: Record<string, boolean> = {},
) {
  const mutate = vi.fn();
  const parsed: ParsedArgs = {
    positional: ["capture"],
    flags: new Map(Object.entries(flags)),
  };
  const context = {
    parsed,
    repository: {
      root: "/repo",
      environment: {
        name: "nonprod",
        kubeContext: "kore-nonprod",
        features,
      },
    },
    runner,
    json: true,
    mutate,
  } as unknown as CommandContext;
  return { context, mutate };
}

test("a dry run lists the certificate Secrets and runs no write", async () => {
  const runner = new RecordingRunner([
    {
      stdout: kubectlList([tlsSecret("kore-platform-wildcard-tls")]),
      stderr: "",
      code: 0,
    },
  ]);
  const { context, mutate } = contextWith(
    { environment: "nonprod", namespace: "kore-system" },
    runner,
  );
  expect(await certificateCommand(context)).toBe(0);
  expect(mutate).not.toHaveBeenCalled();
  expect(runner.calls.map(({ args }) => args)).toEqual([
    [
      "--context",
      "kore-nonprod",
      "--namespace",
      "kore-system",
      "get",
      "secrets",
      "-o",
      "json",
    ],
  ]);
  expect(print).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "dry-run",
      secrets: [
        {
          name: "kore-platform-wildcard-tls",
          issuer: {
            name: "letsencrypt-production",
            kind: "ClusterIssuer",
            group: "cert-manager.io",
          },
          names: CERT_NAMES,
          endDate: CERT_END_DATE,
        },
      ],
      skipped: [],
    }),
    true,
  );
});

test("a real run is refused while certificate-capture is off, before any Secret is read", async () => {
  const runner = new RecordingRunner();
  const { context, mutate } = contextWith(
    { environment: "nonprod", namespace: "kore-system", write: true },
    runner,
    { "certificate-capture": false },
  );
  await expect(certificateCommand(context)).rejects.toThrow(
    "certificate-capture is off in nonprod",
  );
  expect(runner.calls).toEqual([]);
  expect(mutate).not.toHaveBeenCalled();
});
