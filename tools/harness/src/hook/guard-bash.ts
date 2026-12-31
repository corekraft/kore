import { heavyRunFindings } from "./guard-heavy-form.js";
import { checkBashSegment } from "./guard-bash-segment.js";
import { bareGlob } from "./guard-bare-glob.js";
import { unquotedGlob } from "./guard-unquoted-glob.js";
import { domainLeak } from "./guard-leak.js";
import {
  checkProcessKill,
  checkProcessKillTarget,
  processKillWarning,
} from "./guard-process-kill.js";
import {
  execGlobQualifier,
  rawWords,
  scriptOf,
  shellText,
  splitSegments,
} from "./guard-shell.js";
import {
  applyMode,
  block,
  warn,
  weigh,
  type Finding,
  type GuardContext,
  type Verdict,
} from "./guard-verdict.js";

function globQualifier(command: string): Finding {
  const text = shellText(command);
  const qualifier =
    execGlobQualifier(text) ??
    splitSegments(text)
      .map(scriptOf)
      .map((script) =>
        script === undefined ? undefined : execGlobQualifier(script),
      )
      .find((found) => found !== undefined);
  return qualifier === undefined
    ? null
    : block(
        "unquoted-glob",
        `${qualifier} is a zsh glob qualifier that runs code (e:'...' or +function) when the word expands. ` +
          "Instead, list the files with a plain glob or `find`, and run the command on the result in a separate step.",
      );
}

function equalsWord(command: string): Finding {
  const text = shellText(command).replace(/\$?\(\([^)]*\)\)/g, "");
  const equals = text.includes("[[")
    ? undefined
    : rawWords(text).find((w) => w.equals);
  return equals
    ? warn(
        "equals-word",
        `${equals.text} starts with an unquoted =, which zsh expands as a command lookup ("${equals.text.slice(1)} not found"). ` +
          `Instead, quote it: '${equals.text}'.`,
      )
    : null;
}

function fault(rule: string, error: unknown, ctx: GuardContext): Finding {
  const reason = error instanceof Error ? error.message : String(error);
  return ctx.modeOf(rule) === "audit"
    ? warn(
        rule,
        `The rule \`${rule}\` could not judge this command (${reason}). The command runs in audit. Report this fault to the harness owner.`,
      )
    : block(
        rule,
        `The rule \`${rule}\` could not judge this command (${reason}). The command is refused in enforce. Report this fault to the harness owner.`,
      );
}

function faulted(
  rule: string,
  evaluate: () => Finding,
  ctx: GuardContext,
): Finding {
  try {
    return evaluate();
  } catch (error) {
    return fault(rule, error, ctx);
  }
}

export async function evaluateBash(
  command: string,
  ctx: GuardContext,
  table?: Parameters<typeof checkProcessKillTarget>[1],
): Promise<Verdict> {
  const zsh = ctx.verifiedBash !== true;
  const found: Finding[] = [
    zsh ? unquotedGlob(command) : null,
    globQualifier(command),
  ];
  for (const segment of splitSegments(command)) {
    found.push(...(await checkBashSegment(segment, ctx)));
  }
  found.push(...(await heavyRunFindings(command, ctx, evaluateBash)));
  if (zsh) {
    found.push(await bareGlob(command, ctx), equalsWord(command));
  }
  found.push(domainLeak(command, ctx.platformDomain));
  const killRefusal = faulted(
    "process-kill",
    () => checkProcessKill(command),
    ctx,
  );
  const killTarget = faulted(
    "process-kill-target",
    () => checkProcessKillTarget(command, table),
    ctx,
  );
  const killWarning = faulted(
    "process-kill-target",
    () => processKillWarning(command),
    ctx,
  );
  found.push(killRefusal, killTarget);
  return weigh([
    ...found.map((finding) => applyMode(finding, ctx)),
    killWarning,
  ]);
}
