import { type Panel, type PageContent } from "./page-content-types.js";
import { PageError } from "./page-error.js";
import { PAGE, type Shape } from "./page-shape.js";

export type { PageContent } from "./page-content-types.js";

const NOUNS: Readonly<Record<Shape["kind"], string>> = {
  text: "a plain string",
  url: "an https link",
  flag: "true or false",
  choice: "one of the allowed words",
  list: "a list",
  record: "an object",
};

const kindOf = (value: unknown): string => {
  if (Array.isArray(value)) {
    return "a list";
  }
  if (value === null) {
    return "null";
  }
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
};

const plural = (count: number): string =>
  `${count} item${count === 1 ? "" : "s"}`;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function checkText(value: unknown, path: string, problems: string[]): void {
  if (typeof value !== "string") {
    problems.push(
      `${path}: must be a plain string. Write words, not ${kindOf(value)}.`,
    );
  } else if (value.trim() === "") {
    problems.push(`${path}: is empty. Write at least one word.`);
  }
}

function checkRecord(
  value: unknown,
  shape: Extract<Shape, { kind: "record" }>,
  path: string,
  problems: string[],
): void {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    problems.push(
      `${path}: must be an object. Write it as { ... } with the fields in the example.`,
    );
    return;
  }
  const given = value as Record<string, unknown>;
  const dotted = (key: string): string =>
    path === "" ? key : `${path}.${key}`;
  for (const key of Object.keys(given)) {
    if (!(key in shape.fields)) {
      problems.push(
        `${dotted(key)}: unknown field. Remove it; the page takes only the fields in the example.`,
      );
    }
  }
  for (const [key, field] of Object.entries(shape.fields)) {
    const present = given[key];
    if (present !== undefined) {
      check(present, field, dotted(key), problems);
    } else if (!shape.optional?.includes(key)) {
      problems.push(
        `${dotted(key)}: missing. Add "${key}" as ${NOUNS[field.kind]}.`,
      );
    }
  }
}

function check(
  value: unknown,
  shape: Shape,
  path: string,
  problems: string[],
): void {
  switch (shape.kind) {
    case "text":
      return checkText(value, path, problems);
    case "url":
      if (typeof value !== "string" || !isHttps(value)) {
        problems.push(
          `${path}: must be an https link. Write a full address that starts with https://.`,
        );
      }
      return;
    case "flag":
      if (typeof value !== "boolean") {
        problems.push(`${path}: must be true or false. Write true or false.`);
      }
      return;
    case "choice":
      if (typeof value !== "string" || !shape.values.includes(value)) {
        problems.push(
          `${path}: ${JSON.stringify(value)} is not allowed. Finish the research, then use one of: ${shape.values.join(", ")}.`,
        );
      }
      return;
    case "list":
      if (!Array.isArray(value)) {
        problems.push(`${path}: must be a list. Write it as [ ... ].`);
      } else if (value.length < shape.min) {
        problems.push(`${path}: needs at least ${plural(shape.min)}. Add one.`);
      } else {
        value.forEach((item, i) =>
          check(item, shape.item, `${path}[${i}]`, problems),
        );
      }
      return;
    default:
      return checkRecord(value, shape, path, problems);
  }
}

function checkPanel(panelAt: Panel, path: string, problems: string[]): void {
  const ids = new Set<string>();
  panelAt.groups.forEach((group, g) =>
    group.boxes.forEach((box, b) => {
      if (ids.has(box.id)) {
        problems.push(
          `${path}.groups[${g}].boxes[${b}].id: "${box.id}" is used twice in this panel. Give each box its own id.`,
        );
      }
      ids.add(box.id);
    }),
  );
  panelAt.links.forEach((link, i) => {
    const unknown = (id: string, where: string): void => {
      if (!ids.has(id)) {
        problems.push(
          `${where}: "${id}" is not a box id in this panel. Use one of: ${[...ids].join(", ")}.`,
        );
      }
    };
    unknown(link.from, `${path}.links[${i}].from`);
    unknown(link.to, `${path}.links[${i}].to`);
    if (link.from === link.to) {
      problems.push(
        `${path}.links[${i}]: joins box "${link.from}" to itself. Link two different boxes.`,
      );
    }
  });
}

function checkOptions(page: PageContent, problems: string[]): void {
  const names = new Map<string, number>();
  page.options.forEach((option, i) => {
    const first = names.get(option.name);
    if (first !== undefined) {
      problems.push(
        `options[${i}].name: "${option.name}" repeats options[${first}].name. Give each option its own name.`,
      );
    }
    names.set(option.name, first ?? i);
  });
  const recommended = page.options.filter((option) => option.recommended);
  if (recommended.length !== 1) {
    problems.push(
      `options: exactly one option must have "recommended": true, and ${recommended.length} do. Mark the option you recommend.`,
    );
    return;
  }
  const losers = page.options
    .filter((option) => !option.recommended)
    .map((o) => o.name);
  const seen = new Map<string, number>();
  page.why.losses.forEach((loss, i) => {
    const first = seen.get(loss.option);
    if (!losers.includes(loss.option)) {
      problems.push(
        `why.losses[${i}].option: "${loss.option}" is not the name of an option that loses. Use one of: ${losers.join(", ")}.`,
      );
    } else if (first !== undefined) {
      problems.push(
        `why.losses[${i}].option: "${loss.option}" already has a reason at why.losses[${first}]. Keep one.`,
      );
    }
    seen.set(loss.option, first ?? i);
  });
  for (const name of losers) {
    if (!seen.has(name)) {
      problems.push(
        `why.losses: no reason for the option "${name}". Add { "option": "${name}", "reason": ... }.`,
      );
    }
  }
}

function checkAcross(page: PageContent): string[] {
  const problems: string[] = [];
  page.diagrams.forEach((diagram, i) => {
    checkPanel(diagram.today, `diagrams[${i}].today`, problems);
    checkPanel(diagram.after, `diagrams[${i}].after`, problems);
  });
  checkOptions(page, problems);
  return problems;
}

function refuse(problems: readonly string[]): never {
  throw new PageError(
    `The page file has ${problems.length} problem${problems.length === 1 ? "" : "s"}:\n${problems.map((p) => `- ${p}`).join("\n")}\nFix each one and run the same command again. Nothing was written.`,
  );
}

export function parsePage(source: string): PageContent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new PageError(
      `The page file is not valid JSON: ${why}. Fix the JSON and run the same command again.`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new PageError(
      "The page file must be one JSON object with the fields in the example. Write { ... } and run the same command again.",
    );
  }
  const problems: string[] = [];
  check(parsed, PAGE, "", problems);
  if (problems.length > 0) {
    refuse(problems);
  }
  const page = parsed as PageContent;
  const across = checkAcross(page);
  if (across.length > 0) {
    refuse(across);
  }
  return page;
}
