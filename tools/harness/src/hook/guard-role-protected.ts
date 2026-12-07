import { posix } from "node:path";
import { expand, withSubstitutions } from "./guard-role-merge.js";
import { bundleHelpRequest } from "./guard-role-writes.js";
import { commandOf, splitSegments } from "./guard-shell.js";
import { block, type Finding } from "./guard-verdict.js";

function globMatches(pattern: string, text: string): boolean {
  if (text.startsWith(".") && !pattern.startsWith(".")) {
    return false;
  }
  const units = pattern.replace(/\[[^\]]*\]/g, "?");
  let p = 0;
  let t = 0;
  let star = -1;
  let resume = 0;
  while (t < text.length) {
    if (units[p] === "*") {
      star = p++;
      resume = t;
    } else if (units[p] === "?" || units[p] === text[t]) {
      p++;
      t++;
    } else if (star >= 0) {
      p = star + 1;
      t = ++resume;
    } else {
      return false;
    }
  }
  return units.slice(p).replace(/\*/g, "") === "";
}

const literals = (part: string): number => part.replace(/[*?[\]]/g, "").length;
const MIN_LITERALS = 3;

function namesPath(
  parts: readonly string[],
  target: readonly string[],
  exact = false,
): boolean {
  return (
    (exact ? parts.length === target.length : parts.length >= target.length) &&
    target.every((name, i) => globMatches(parts[i] as string, name)) &&
    parts
      .slice(0, target.length)
      .reduce((sum, part) => sum + literals(part), 0) >= MIN_LITERALS
  );
}

const componentsOf = (word: string): string[] =>
  posix
    .normalize(word.replace(/^~(?=\/)/, "~home"))
    .split("/")
    .filter((part) => part !== "" && part !== ".");

function pathForms(word: string): string[] {
  const bare = word.replace(/^\d*[<>][>|]?|^&>>?/, "");
  const value = bare.startsWith("-") ? bare.slice(bare.indexOf("=") + 1) : bare;
  return [bare, value];
}

const HOST_SECRETS = [[".ssh"], [".kube", "config"], [".config", "gh"]];

const HOME_DIR = /^(?:~|\$HOME|\$\{HOME\}|\/Users\/[^/]+|\/home\/[^/]+)\/*$/;
const SECRET_PARENTS = [".kube", ".config"];

function searchesHostSecret(path: string): boolean {
  const last = componentsOf(path).at(-1) ?? "";
  return (
    namesHostSecret(path) ||
    HOME_DIR.test(path) ||
    SECRET_PARENTS.some(
      (parent) => globMatches(last, parent) && literals(last) >= MIN_LITERALS,
    )
  );
}

function namesHostSecret(path: string): boolean {
  const parts = componentsOf(path);
  return parts.some((_, from) =>
    HOST_SECRETS.some((secret) => namesPath(parts.slice(from), secret)),
  );
}

const PATH_FIELDS = ["file_path", "notebook_path", "path"];

const SEARCHERS = new Set(["grep", "egrep", "fgrep", "rg", "ag"]);
const WALKERS = new Set([...SEARCHERS, "find"]);

function operands(segment: readonly string[]): string[] {
  const { name, args } = commandOf(segment);
  if (!SEARCHERS.has(name)) {
    return [...segment];
  }
  const patterned = args.some((arg) => /^-[a-zA-Z]*e$|^--regexp/.test(arg));
  let skipped = patterned;
  return args.filter((arg, i) => {
    const pattern = /^-[a-zA-Z]*e$|^--regexp$/.test(args[i - 1] ?? "");
    if (!skipped && !arg.startsWith("-")) {
      skipped = true;
      return false;
    }
    return !pattern;
  });
}

function searchRoots(tool: string, input: Record<string, unknown>): string[] {
  const command = input["command"];
  if (tool === "Bash" && typeof command === "string") {
    return splitSegments(command).flatMap((segment) =>
      WALKERS.has(commandOf(segment).name) ? operands(segment) : [],
    );
  }
  const path = input["path"];
  return (tool === "Grep" || tool === "Glob") && typeof path === "string"
    ? [path]
    : [];
}

function pathsNamed(tool: string, input: Record<string, unknown>): string[] {
  const fields = tool === "Glob" ? [...PATH_FIELDS, "pattern"] : PATH_FIELDS;
  const fromFields = fields.flatMap((field) => {
    const value = input[field];
    return typeof value === "string" ? [value] : [];
  });
  const command = input["command"];
  const words =
    tool === "Bash" && typeof command === "string"
      ? splitSegments(command)
          .flatMap(operands)
          .filter((word) => !/\s/.test(word))
      : [];
  return [...fromFields, ...words].flatMap(pathForms);
}

const hostSecret = (): Finding =>
  block(
    "secret-path",
    "~/.ssh, ~/.kube/config and ~/.config/gh hold keys and tokens, and no role-bound pane may read or write them. " +
      "Instead, use `gh` and `kubectl` as they are configured, or ask the user to handle the credential.",
  );

const gated = (role: string, what: string): Finding =>
  block(
    "role-no-merge",
    `${what} activates a flag, records an outcome or dispatches a workflow, which the ${role} role may not do. ` +
      "Instead, report that it is ready, and the person or the loop runs it.",
  );

const linesOf = (command: string): string[][] =>
  withSubstitutions(command).flatMap((segment) => expand(segment));

const WITHOUT_VALUE = new Set(["-R", "--repo"]);

function dispatchesWorkflow(args: readonly string[]): boolean {
  const plain = args.filter(
    (arg, i) =>
      !WITHOUT_VALUE.has(arg) &&
      !WITHOUT_VALUE.has(args[i - 1] ?? "") &&
      !arg.startsWith("--repo=") &&
      !/^-R./.test(arg),
  );
  return (
    (plain[0] === "workflow" && plain[1] === "run") ||
    (plain[0] === "api" && plain.some((arg) => /\/dispatches\b/.test(arg)))
  );
}

const GATED_HARNESS = ["flag activate", "outcome record"];
const INTERPRETERS = new Set(["node", "bash", "sh", "zsh", "dash", "ksh"]);
const HARNESS_SCRIPT = /(?:^|\/)harness\.(?:mjs|sh)$/;

function harnessWords(line: readonly string[]): readonly string[] | undefined {
  const { name, args } = commandOf(line);
  if (INTERPRETERS.has(name)) {
    const at = args.findIndex((arg) => HARNESS_SCRIPT.test(arg));
    return at < 0 ? undefined : args.slice(at + 1);
  }
  return /^harness(?:\.mjs|\.sh)?$/.test(name) ? args : undefined;
}

function runsGated(line: readonly string[], helpExempt: boolean): boolean {
  const { name, args } = commandOf(line);
  const harness = harnessWords(line);
  return (
    (name === "gh" && dispatchesWorkflow(args)) ||
    (harness !== undefined &&
      GATED_HARNESS.includes(`${harness[0] ?? ""} ${harness[1] ?? ""}`) &&
      !(helpExempt && bundleHelpRequest(line)))
  );
}

export function checkProtected(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  root: string,
  helpExempt = false,
): Finding {
  if (
    pathsNamed(tool, input).some(namesHostSecret) ||
    searchRoots(tool, input).flatMap(pathForms).some(searchesHostSecret)
  ) {
    return hostSecret();
  }
  if (role !== "writer" && role !== "decision-page") {
    return null;
  }
  const command = input["command"];
  if (tool !== "Bash" || typeof command !== "string") {
    return null;
  }
  const gate = linesOf(command).find((line) => runsGated(line, helpExempt));
  return gate === undefined ? null : gated(role, `\`${gate.join(" ")}\``);
}
