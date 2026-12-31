import { heavyRunFindings } from "./guard-heavy-form.js";
import { checkBashSegment } from "./guard-bash-segment.js";
import { bareGlob } from "./guard-bare-glob.js";
import { unquotedGlob } from "./guard-unquoted-glob.js";
import { domainLeak } from "./guard-leak.js";
import { processKill } from "./guard-process-kill.js";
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

export async function evaluateBash(
  command: string,
  ctx: GuardContext,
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
  const kill = processKill(command);
  found.push(kill.refusal, kill.target);
  return weigh([
    ...found.map((finding) => applyMode(finding, ctx)),
    kill.warning,
  ]);
}
