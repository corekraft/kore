import {
  measuringLine,
  proofAudit,
  unprovenLine,
  waivedLine,
} from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { auditHelp } from "./flag-audit-help.js";
import { auditVps } from "./flag-audit-vps.js";
import { FAILED, guarded, root } from "./flag-command-helpers.js";

async function auditFlags(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const base = await root(context);
  const { unproven, waived, measuring } = await proofAudit(
    deps.fs,
    deps.clock,
    base,
  );
  if (unproven.length === 0) {
    deps.stdout(
      json
        ? `${JSON.stringify({ unproven, waived, measuring })}\n`
        : `Flag audit passed: no flag is on without proof.\n${waived.map((w) => `${waivedLine(w)}\n`).join("")}${measuring.map((m) => `${measuringLine(m)}\n`).join("")}`,
    );
    return 0;
  }
  const lines = unproven.map(unprovenLine);
  deps.stderr(
    json
      ? `${JSON.stringify({ unproven, waived, measuring })}\n`
      : `${lines.join("\n")}\n`,
  );
  return FAILED;
}

export const audit: Command = {
  help: auditHelp,
  summary:
    "fail when a flag is on in any environment overlay without a recorded verification outcome",
  options: { vps: "boolean" },
  run: (context) =>
    guarded(context, async () =>
      context.options["vps"] === true
        ? auditVps(context, await root(context))
        : auditFlags(context),
    ),
};
