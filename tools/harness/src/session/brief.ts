import { extractPaths, skillsForPaths } from "./skill-lookup.js";

interface BriefBase {
  task: string;
  name: string;
  /** The session's role; only the roles that push code get the live-proof section. */
  role?: string;
}

/**
 * The product an on-demand role's item carries (plan 18 Step 6, #2352): the domain documents of that product's folder,
 * or `unread` when GitHub could not say which product the item is.
 */
export type ProductBrief =
  | {
      readonly kind: "documents";
      readonly product: string;
      readonly files: readonly string[];
    }
  | { readonly kind: "unread" };

/** A session finishes by running session report, and a paired one messages its partner by name. */
export type BriefInput = BriefBase & { group?: string; product?: ProductBrief };

/** The roles that push code, so they follow the review rules; read-only roles never do. */
const PUSHING_ROLES: ReadonlySet<string> = new Set(["writer", "fixer"]);

/** The finish of a writer, which may write a file: its summary as an argument, or a file under .kore/report for a long one. */
const HC_FINISH_WRITER = [
  "When you finish, print your summary, then as your very last action run `node skills/bin/harness.mjs session report --outcome <done|blocked> --summary <your summary>`, quoting the summary as one argument. For a long summary, write it under .kore/report and pass `--file <path>` in place of `--summary`. Use blocked only when you cannot go on without a person. Each report takes the next seq, so a rework reports again.",
].join("\n");

/** The finish of a read-only role, which writes no file: its summary goes to session report on stdin, as a heredoc. */
const HC_FINISH_READ =
  "When you finish, print your summary, then as your very last action run `node skills/bin/harness.mjs session report --outcome <done|blocked> --summary - <<'EOF'`, with your summary on the lines after it, then a line that reads EOF. Use blocked only when you cannot go on without a person. Each report takes the next seq, so a rework reports again.";

/** A task that already names its own session report is finished by it, so no second finish is added. */
const namesOwnFinish = (task: string): boolean =>
  /harness\.mjs session report\b/.test(task);

/** The line a paired session gets: its partner is reached by name, never by an address. */
function groupLine(group: string): string {
  return `Your group is ${group}: a partner session shares it. To message a session you are paired with, run \`node skills/bin/harness.mjs session send <peer name>\`, where <peer name> is that session's name, given in your task.`;
}

/**
 * The live-proof rule for a pushing session. It is the one standing rule the brief keeps: it turns on
 * a proof pinned to a head, which only this session's brief can name. Every other standing rule has
 * its one owner in the role's definition (writer.md).
 */
const LIVE_PROOF = [
  "Live proof:",
  "- While a live proof is pinned to a head, change no code, because a change invalidates that proof.",
].join("\n");

/** The skills section: the skills the task's paths call for, or a statement that none was named. */
function skillSection(task: string): string {
  const skills = skillsForPaths(extractPaths(task));
  if (skills.length === 0) {
    return [
      "Skills:",
      "- No skill was named, because the brief names no path that one covers.",
    ].join("\n");
  }
  const named = skills.map((skill) => `\`${skill}\``);
  const list =
    named.length === 1
      ? named[0]
      : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
  return [
    "Skills for the paths you change:",
    `- Load ${list} with the Skill tool before you edit.`,
  ].join("\n");
}

/** The product section: the domain documents of the item's product, or the reason none can be named. */
function productSection(product: ProductBrief): string[] {
  if (product.kind === "unread") {
    return [
      "Product:",
      "- GitHub could not say which product this item belongs to, so no domain documents are named. Read docs/domains/context-map.md for the products.",
    ];
  }
  return [
    `Product: ${product.product}. Read its domain documents before you start:`,
    ...product.files.map((file) => `- ${file}`),
  ];
}

/** The task, the session name, the product section, the skills and live-proof sections for pushing roles, and the finish instructions. */
export function buildBrief(input: BriefInput): string {
  const { task, name, role } = input;
  const product =
    input.product === undefined ? [] : [...productSection(input.product), ""];
  const followUp =
    role !== undefined && PUSHING_ROLES.has(role)
      ? [skillSection(task), "", LIVE_PROOF, ""]
      : [];
  const group = input.group === undefined ? [] : [groupLine(input.group), ""];
  const finish = namesOwnFinish(task)
    ? []
    : [
        role !== undefined && PUSHING_ROLES.has(role)
          ? HC_FINISH_WRITER
          : HC_FINISH_READ,
      ];
  return [
    task,
    "",
    `You are ${name}; your session name is ${name}.`,
    "",
    ...product,
    ...followUp,
    ...group,
    ...finish,
  ]
    .join("\n")
    .trimEnd();
}
