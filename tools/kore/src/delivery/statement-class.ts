export type StatementClass =
  { class: "expand" } | { class: "contract"; reason: string };

const SNIPPET_LENGTH = 60;
const NOT_PLAIN_COLUMN = [
  "generated",
  "unique",
  "primary",
  "references",
  "check",
  "identity",
  "exclude",
];

export function classifyStatement(statement: string): StatementClass {
  if (isExpand(normalise(statement))) {
    return { class: "expand" };
  }
  const shown = statement.replace(/\s+/g, " ").trim();
  const cut =
    shown.length > SNIPPET_LENGTH
      ? `${shown.slice(0, SNIPPET_LENGTH)}...`
      : shown;
  return { class: "contract", reason: `not on the expand allowlist: ${cut}` };
}

function normalise(statement: string): string {
  return statement
    .toLowerCase()
    .replace(/([(),])/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();
}

function isExpand(statement: string): boolean {
  return (
    isCreateTable(statement) ||
    isCreateIndexConcurrently(statement) ||
    isExpandAlter(statement)
  );
}

function isCreateTable(statement: string): boolean {
  return /^create table (if not exists )?\S+ \( .*\)$/.test(statement);
}

function isCreateIndexConcurrently(statement: string): boolean {
  return /^create index concurrently (if not exists )?(\S+ )?on /.test(
    statement,
  );
}

function isExpandAlter(statement: string): boolean {
  const match = /^alter table (if exists )?(only )?\S+ (.+)$/.exec(statement);
  if (match === null) {
    return false;
  }
  const action = match[3] ?? "";
  if (topLevelCommas(action) > 0) {
    return false;
  }
  return isExpandAddColumn(action) || isExpandAddConstraint(action);
}

function isExpandAddColumn(action: string): boolean {
  const match = /^add column (if not exists )?\S+ (.+)$/.exec(action);
  if (match === null) {
    return false;
  }
  const tokens = (match[2] ?? "").split(" ");
  if (tokens.some((token) => NOT_PLAIN_COLUMN.includes(token))) {
    return false;
  }
  const notNull = tokens.some(
    (token, index) => token === "not" && tokens[index + 1] === "null",
  );
  return !notNull || tokens.includes("default");
}

function isExpandAddConstraint(action: string): boolean {
  return /^add constraint \S+ .+ not valid$/.test(action);
}

function topLevelCommas(text: string): number {
  let depth = 0;
  let commas = 0;
  for (const token of text.split(" ")) {
    if (token === "(") {
      depth++;
    } else if (token === ")") {
      depth--;
    } else if (token === "," && depth === 0) {
      commas++;
    }
  }
  return commas;
}
