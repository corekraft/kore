import { basename, extname } from "node:path";

const ignoreName =
  /^(?:\.gitignore|\.prettierignore|.*\.dockerignore|\.helmignore|\.trufflehog-exclude.*)$/u;
const helmComment = /^(?:#|\{\{(?:-\s+)?\/\*)/u;
const scalarHeader =
  /^(?<sequence>(?:- +)*)(?<mapping>(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|(?:[^:#]|:(?! ))+): +)?[|>](?<modifiers>[+-]?[1-9]?|[1-9][+-])(?: +#.*)? *$/u;

const prefixesByLanguage = {
  Jinja: ["{#"],
  Npmrc: ["#", ";"],
  AnsibleCfg: ["#", ";"],
  AptConf: ["//"],
  Systemd: ["#", ";"],
};

function lineStartLanguage(path) {
  const name = basename(path);
  const extension = extname(name);
  if (extension.toLowerCase() === ".md") return undefined;
  if (extension === ".toml") return "Toml";
  if (name === ".gitattributes") return "Gitattributes";
  if (name === ".npmrc") return "Npmrc";
  if (name === "ansible.cfg") return "AnsibleCfg";
  if (name === "20auto-upgrades") return "AptConf";
  if (extension === ".j2") return "Jinja";
  if (ignoreName.test(name)) return "Ignore";
  if (name.startsWith("Dockerfile")) return "Dockerfile";
  if (extension === ".rego") return "Rego";
  if (extension === ".conf") return "Conf";
  if (extension === ".timer") return "Systemd";
  if (
    extension === ".tpl" ||
    extension === ".gotmpl" ||
    path.split("/").slice(0, -1).includes("templates")
  ) {
    return "Helm";
  }
  return undefined;
}

function scanHelmLines(sourceLines) {
  const lines = [];
  let scalar;
  for (const [index, line] of sourceLines.entries()) {
    const text = line.trimStart();
    if (text === "") continue;
    const indent = line.length - text.length;
    if (scalar) {
      if (indent >= (scalar.contentIndent ?? scalar.headerIndent + 1)) {
        scalar.contentIndent ??= indent;
        continue;
      }
      scalar = undefined;
    }
    if (helmComment.test(text)) {
      lines.push(index + 1);
      continue;
    }
    const header = scalarHeader.exec(text)?.groups;
    if (header) {
      const sequenceIndent = header.mapping
        ? header.sequence.length
        : Math.max(0, header.sequence.lastIndexOf("-"));
      const headerIndent = indent + sequenceIndent;
      const explicitIndent = Number(/[1-9]/u.exec(header.modifiers)?.[0]);
      scalar = {
        headerIndent,
        contentIndent: explicitIndent
          ? headerIndent + explicitIndent
          : undefined,
      };
    }
  }
  return lines;
}

export function scanLineStartComments(path, source) {
  const language = lineStartLanguage(path);
  if (language === undefined) return undefined;
  const sourceLines = source.split(/\r?\n/u);
  if (language === "Helm")
    return { language, lines: scanHelmLines(sourceLines) };

  const prefixes = prefixesByLanguage[language] ?? ["#"];
  const lines = [];
  for (const [index, line] of sourceLines.entries()) {
    const text = line.trimStart();
    if (language === "Dockerfile" && /^#\s*syntax\s*=\s*\S/iu.test(text))
      continue;
    if (prefixes.some((prefix) => text.startsWith(prefix)))
      lines.push(index + 1);
  }
  return { language, lines };
}
