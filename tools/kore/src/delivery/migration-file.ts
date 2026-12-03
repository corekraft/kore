import { splitStatements } from "./sql-lexer.js";
import { classifyStatement } from "./statement-class.js";

export type MigrationFile =
  | { path: string; class: "expand" }
  | { path: string; class: "contract"; reason: string };

export function classifyMigrationFile(
  path: string,
  text: string,
): MigrationFile {
  if (!path.endsWith(".sql")) {
    return contract(path, "not a .sql file");
  }
  const split = splitStatements(text);
  if ("error" in split) {
    return contract(path, split.error);
  }
  if (split.statements.length === 0) {
    return contract(path, "no statements");
  }
  for (const statement of split.statements) {
    const result = classifyStatement(statement);
    if (result.class === "contract") {
      return contract(path, result.reason);
    }
  }
  return { path, class: "expand" };
}

function contract(path: string, reason: string): MigrationFile {
  return { path, class: "contract", reason };
}
