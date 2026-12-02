import { extractPaths, skillsForPaths } from "./skill-lookup.js";

interface BriefBase {
  task: string;
  name: string;
  role?: string;
}

export type ProductBrief =
  | {
      readonly kind: "documents";
      readonly product: string;
      readonly files: readonly string[];
    }
  | { readonly kind: "unread" };

export type BriefInput = BriefBase & { group?: string; product?: ProductBrief };

const PUSHING_ROLES: ReadonlySet<string> = new Set(["writer", "fixer"]);

const HC_FINISH_WRITER = [
  "When you finish, print your summary, then as your very last action run `node skills/bin/harness.mjs session report --outcome <done|blocked> --summary <your summary>`, quoting the summary as one argument. For a long summary, write it under .kore/report and pass `--file <path>` in place of `--summary`. Use blocked only when you cannot go on without a person. Each report takes the next seq, so a rework reports again.",
].join("\n");

const HC_FINISH_READ =
  "When you finish, print your summary, then as your very last action run `node skills/bin/harness.mjs session report --outcome <done|blocked> --summary - <<'EOF'`, with your summary on the lines after it, then a line that reads EOF. Use blocked only when you cannot go on without a person. Each report takes the next seq, so a rework reports again.";

const namesOwnFinish = (task: string): boolean =>
  /harness\.mjs session report\b/.test(task);

function groupLine(group: string): string {
  return `Your group is ${group}: a partner session shares it. To message a session you are paired with, run \`node skills/bin/harness.mjs session send <peer name>\`, where <peer name> is that session's name, given in your task.`;
}

const LIVE_PROOF = [
  "Live proof:",
  "- While a live proof is pinned to a head, change no code, because a change invalidates that proof.",
].join("\n");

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
