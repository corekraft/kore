import { commandOf } from "./guard-shell.js";
import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { block, type GuardContext, type Hit } from "./guard-verdict.js";

export const SECRET_OUTPUT_FLAG = "secret-output-check";

export const secretNarrowOn = (
  fs: FileSystem,
  root: string,
): Promise<boolean> => localFlagOn(fs, root, SECRET_OUTPUT_FLAG);

export const SECRET_PATH =
  /(^|[/\s>'"=])\.kore\/(keys\/|state\/[^/\s'"]*token)/;
export const SECRET_SAFE = new Set(["ls", "stat", "test", "["]);
const TEXT_FLAGS = ["-m", "--message", "--body", "--title", "--subject"];
const TEXT_COMMANDS = new Set(["echo", "printf"]);
const REDIRECT_OPERATOR = /^\d*(>>?|<)$/;
const SHELL_SYNTAX = /[$`()<>|;&]/;
const INTERPRETERS = new Set([
  "bash",
  "sh",
  "zsh",
  "dash",
  "eval",
  "env",
  "xargs",
  "python",
  "python3",
  "perl",
  "ruby",
  "node",
  "ssh",
]);

const isRedirect = (token: string): boolean => /^\d*(>>?|<)/.test(token);

const isTextFlag = (token: string, previous: string): boolean =>
  TEXT_FLAGS.some((flag) => previous === flag || token.startsWith(`${flag}=`));

const MESSAGE_ACTIONS = new Set(["create", "comment", "edit"]);

const isMessageCommand = (name: string, args: readonly string[]): boolean => {
  const subcommand = args.find((arg) => !arg.startsWith("-"));
  if (name === "git") {
    return subcommand === "commit" || subcommand === "tag";
  }
  return (
    name === "gh" &&
    (args[0] === "pr" || args[0] === "issue") &&
    MESSAGE_ACTIONS.has(args[1] ?? "")
  );
};

export function namesSecretPath(segment: readonly string[]): boolean {
  const { name, args } = commandOf(segment);
  const interpreted = INTERPRETERS.has(name);
  const message = isMessageCommand(name, args);
  return segment.some((token, index) => {
    if (!SECRET_PATH.test(token)) {
      return false;
    }
    const previous = segment[index - 1] ?? "";
    if (
      interpreted ||
      REDIRECT_OPERATOR.test(previous) ||
      isRedirect(token) ||
      SHELL_SYNTAX.test(token)
    ) {
      return true;
    }
    if (message && isTextFlag(token, previous)) {
      return false;
    }
    return !TEXT_COMMANDS.has(name);
  });
}

export const secretBlock = (): Hit =>
  block(
    "secret-path",
    "Key and token material under .kore/ must not be read or written directly. " +
      "Instead, use a kore command that streams the secret through stdin, or ask the user to handle it.",
  );

export const readsKoreKeychain = (
  name: string,
  args: readonly string[],
): boolean =>
  name === "security" &&
  (args.some((arg) => arg === "dump-keychain" || arg === "export") ||
    (args.includes("find-generic-password") &&
      args.some((arg) => arg.startsWith("kore."))));

export const keychainBlock = (): Hit =>
  block(
    "secret-path",
    "The kore.* keychain items hold the role identities and must not be read or exported by an agent. " +
      "Instead, use `session spawn`, which hands a pane its token without argv, or ask the user to handle it.",
  );

export async function loadSopsPatterns(ctx: GuardContext): Promise<RegExp[]> {
  let text: string;
  try {
    text = await ctx.readFile(`${ctx.root}/.sops.yaml`);
  } catch {
    return [];
  }
  const patterns: RegExp[] = [];
  for (const match of text.matchAll(/path_regex:\s*(.+)$/gm)) {
    const source = (match[1] as string).trim().replace(/^['"]|['"]$/g, "");
    try {
      patterns.push(new RegExp(source));
    } catch {}
  }
  return patterns;
}

export const sopsBlock = (path: string): Hit =>
  block(
    "sops-plaintext",
    `${path} is an encrypted secret path; plaintext must never be written to it. ` +
      "Instead, edit it with `sops <path>` or encrypt through `sops --encrypt`.",
  );
