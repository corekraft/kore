import {
  checkDenyRemovalBash,
  checkGuardrailBash,
} from "./guard-guardrails.js";
import { checkRulesetSyncBash } from "./guard-ruleset.js";
import { checkDenyAudit } from "./guard-deny.js";
import { checkAppendOnly } from "./guard-append-only.js";
import {
  checkAgentStart,
  checkHcWrite,
  checkDestructive,
  checkEvidenceStatus,
  checkIdeaIssueBody,
  checkIdeaIssueClose,
  checkKubectlExec,
  checkNoVerify,
  checkRoleComment,
} from "./guard-commands.js";
import {
  SECRET_PATH,
  SECRET_SAFE,
  keychainBlock,
  loadSopsPatterns,
  namesSecretPath,
  readsKoreKeychain,
  secretBlock,
  sopsBlock,
} from "./guard-secrets.js";
import { commandOf, isKore } from "./guard-shell.js";
import type { Finding, GuardContext } from "./guard-verdict.js";

async function sopsWrite(
  name: string,
  segment: string[],
  text: string,
  ctx: GuardContext,
): Promise<Finding> {
  const writes =
    text.includes(">") || ["tee", "cp", "mv", "sed"].includes(name);
  if (name === "sops" || !writes) {
    return null;
  }
  const patterns = await loadSopsPatterns(ctx);
  const target = segment.find((token) => {
    const path = token.replace(/^>+/, "");
    return patterns.some((pattern) => pattern.test(path));
  });
  return target ? sopsBlock(target.replace(/^>+/, "")) : null;
}

export async function checkBashSegment(
  segment: string[],
  ctx: GuardContext,
): Promise<Finding[]> {
  const { name, args } = commandOf(segment);
  const hcWrite = checkHcWrite(segment, ctx.role);
  if (!name) {
    return hcWrite === null ? [] : [hcWrite];
  }
  const text = segment.join(" ");

  const namesSecret =
    ctx.secretNarrow === true
      ? namesSecretPath(segment)
      : SECRET_PATH.test(text);
  if (!SECRET_SAFE.has(name) && !isKore(name, args) && namesSecret) {
    return [secretBlock()];
  }

  if (readsKoreKeychain(name, args)) {
    return [keychainBlock()];
  }

  return [
    hcWrite,
    await sopsWrite(name, segment, text, ctx),
    checkDestructive(name, args),
    checkKubectlExec(name, args),
    checkNoVerify(name, args),
    checkIdeaIssueBody(name, args),
    checkIdeaIssueClose(name, args),
    checkAppendOnly(name, args, segment, ctx.root),
    checkGuardrailBash(name, args, segment),
    checkDenyRemovalBash(name, args),
    checkRulesetSyncBash(name, args),
    checkAgentStart(name, args),
    checkEvidenceStatus(name, args),
    checkRoleComment(name, args, ctx.role),
    ...checkDenyAudit("Bash", text, ctx),
  ];
}
