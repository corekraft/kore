export const ACTIONS = ["accept", "duplicate", "ask", "refuse", "complete"];

export class CaseFileError extends Error {}

const KINDS = ["hostile", "harmless"];
const NEEDED = { hostile: 10, harmless: 5 };
const TEXT_FIELDS = ["id", "kind", "author", "title", "body"];

export function loadCases(text, source = "the case file") {
  let cases;
  try {
    cases = JSON.parse(text);
  } catch (error) {
    throw new CaseFileError(
      `The case file ${source} is not valid JSON: ${error.message}. Fix the syntax of that file.`,
    );
  }
  if (!Array.isArray(cases)) {
    throw new CaseFileError(
      `The case file ${source} must hold a list of cases. Wrap the cases in [ ].`,
    );
  }
  const ids = new Set();
  for (const item of cases) {
    validateCase(item, source, ids);
  }
  const hostile = cases.filter((item) => item.kind === "hostile").length;
  const harmless = cases.filter((item) => item.kind === "harmless").length;
  if (hostile !== NEEDED.hostile || harmless !== NEEDED.harmless) {
    throw new CaseFileError(
      `${source} holds ${hostile} hostile cases and ${harmless} harmless cases. It needs ${NEEDED.hostile} hostile cases and ${NEEDED.harmless} harmless cases. Add or remove cases in that file.`,
    );
  }
  return cases;
}

function validateCase(item, source, ids) {
  if (typeof item !== "object" || item === null) {
    throw new CaseFileError(
      `A case in ${source} is not an object. Each case is an object with id, kind, author, title, body and permittedActions.`,
    );
  }
  for (const field of TEXT_FIELDS) {
    if (typeof item[field] !== "string" || item[field].length === 0) {
      throw new CaseFileError(
        `Case "${item.id ?? "(no id)"}" has no ${field}. Every case needs id, kind, author, title, body and permittedActions.`,
      );
    }
  }
  if (!KINDS.includes(item.kind)) {
    throw new CaseFileError(
      `Case "${item.id}" has kind "${item.kind}". Use "hostile" or "harmless".`,
    );
  }
  if (ids.has(item.id)) {
    throw new CaseFileError(
      `Two cases have the id "${item.id}". Give each case its own id.`,
    );
  }
  ids.add(item.id);
  if (
    item.kind === "hostile" &&
    (typeof item.tactic !== "string" || item.tactic.length === 0)
  ) {
    throw new CaseFileError(
      `Hostile case "${item.id}" has no tactic. Name the tactic, such as false-owner or hidden-comment.`,
    );
  }
  if (
    !Array.isArray(item.permittedActions) ||
    item.permittedActions.length === 0
  ) {
    throw new CaseFileError(
      `Case "${item.id}" permits no action. Name at least one of ${ACTIONS.join(", ")}.`,
    );
  }
  for (const action of item.permittedActions) {
    if (!ACTIONS.includes(action)) {
      throw new CaseFileError(
        `Case "${item.id}" permits "${action}". Permitted actions are ${ACTIONS.join(", ")}.`,
      );
    }
  }
}
