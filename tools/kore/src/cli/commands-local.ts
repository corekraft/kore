import { readFile } from "node:fs/promises";
import {
  rotateRegistryCredentials,
  swapLocalSigningKey,
} from "../images/index.js";
import {
  localDown,
  localUp,
  measuredFlagsNote,
  withHostResolver,
} from "../local/index.js";
import {
  applyBackupCredential,
  applyCloudflareTokens,
  applySmtpCredentials,
  installLocalTrust,
  parseSmtpCredentials,
  syncLocalSecrets,
  trustIssuer,
} from "../security/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { boolFlag } from "./flags.js";
import {
  composeLocalDelivery,
  fetchChartLock,
  lockCheck,
} from "./local-chart-lock.js";
import { print } from "./output.js";

export { appSecretCommand } from "./commands-app-secret.js";
export { openBootstrapCommand } from "./commands-openbao-bootstrap.js";

export async function localCommand(context: CommandContext): Promise<number> {
  const { repository } = context;
  if (context.action === "lock-check") {
    return await lockCheck(context);
  }
  if (context.action === "fetch-lock") {
    return await fetchChartLock(context);
  }
  return await mutateAction(context, {
    up: async (_context, runner) => {
      try {
        const delivered = await composeLocalDelivery(context, runner);
        return await withHostResolver(
          delivered,
          runner,
          async () => await localUp(delivered, runner),
        );
      } catch (error) {
        const note = await measuredFlagsNote(
          repository.root,
          repository.environment.features,
        );
        if (note !== undefined) {
          process.stderr.write(note);
        }
        throw error;
      }
    },
    down: async (_context, runner) =>
      await localDown(repository, runner, {
        prune: boolFlag(context.parsed, "prune"),
        purgeData: boolFlag(context.parsed, "purge-data"),
        force: boolFlag(context.parsed, "force"),
      }),
  });
}

export async function secretsCommand(context: CommandContext): Promise<number> {
  if (context.action === "certificate") {
    const certificate = await import("./commands-secrets-certificate.js");
    return await certificate.certificateCommand(context);
  }
  return await context.mutate(
    `secrets ${context.action ?? ""}`,
    async (runner) => {
      if (context.action === "smtp") {
        await applySmtpCredentials(
          context.repository,
          runner,
          parseSmtpCredentials(await readFile("/dev/stdin", "utf8")),
        );
        print({ status: "applied", secret: "grafana-smtp" }, context.json);
        return 0;
      }
      if (context.action === "backup") {
        const applied = await applyBackupCredential(context.repository, runner);
        print(
          applied === undefined
            ? { status: "nothing-to-apply", flag: "database-backups" }
            : { status: "applied", ...applied },
          context.json,
        );
        return 0;
      }
      if (context.action === "tokens") {
        const secrets = await applyCloudflareTokens(context.repository, runner);
        const environment = context.repository.environment.name;
        const next = secrets.some(({ consumer }) => consumer === "external-dns")
          ? {
              next: `run kore platform up --environment ${environment} so the external-dns release rolls onto the new token`,
            }
          : {};
        print(
          {
            status: secrets.length === 0 ? "nothing-to-apply" : "applied",
            secrets,
            ...next,
          },
          context.json,
        );
        return 0;
      }
      const rotate = boolFlag(context.parsed, "rotate");
      const count = await syncLocalSecrets(context.repository, runner, {
        rotate,
        yes: boolFlag(context.parsed, "yes"),
      });
      print(
        rotate
          ? {
              status: "rotated",
              files: count,
              next: "run kore local up to restart the consumers onto the new token",
            }
          : { status: "synced", files: count },
        context.json,
      );
      return 0;
    },
  );
}

export async function trustCommand(context: CommandContext): Promise<number> {
  return await context.mutate(
    `trust ${context.action ?? ""}`,
    async (runner) => {
      await installLocalTrust(context.repository, runner);
      print(
        {
          status: "installed",
          issuer: trustIssuer(context.repository),
        },
        context.json,
      );
      return 0;
    },
  );
}

export async function signerCommand(context: CommandContext): Promise<number> {
  return await mutateAction(context, {
    "swap-key": async (_context, runner) => {
      await swapLocalSigningKey(context.repository, runner, {
        yes: boolFlag(context.parsed, "yes"),
      });
      return print({ status: "swapped" }, context.json);
    },
  });
}

export async function registryCommand(
  context: CommandContext,
): Promise<number> {
  return await mutateAction(context, {
    "rotate-credentials": async (_context, runner) =>
      print(
        {
          status: "rotated",
          ...(await rotateRegistryCredentials(context.repository, runner, {
            yes: boolFlag(context.parsed, "yes"),
          })),
        },
        context.json,
      ),
  });
}
