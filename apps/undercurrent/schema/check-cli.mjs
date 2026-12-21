import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkSnapshot } from './check.mjs';

// Checks one document against one schema file. It prints pointers, never the document:
// a message of the checker may quote a value, and the name of an unlisted field is part of the document.

const USAGE = 'Usage: node check-cli.mjs <schema-file> <record-file>';
const UNKNOWN_FIELD = '<unknown-field>';

function listedNames(node, names = new Set()) {
  if (node === null || typeof node !== 'object') return names;
  for (const [name, child] of Object.entries(node.properties ?? {})) {
    names.add(name);
    listedNames(child, names);
  }
  for (const child of Object.values(node.$defs ?? {})) listedNames(child, names);
  listedNames(node.items, names);
  return names;
}

export function pointerOf(path, names) {
  return path
    .split(/(?=\.|\[)/)
    .map((part, index) => {
      if (index === 0 || part.startsWith('[')) return /^(\$|\[\d+\])$/.test(part) ? part : UNKNOWN_FIELD;
      return names.has(part.slice(1)) ? part : `.${UNKNOWN_FIELD}`;
    })
    .join('');
}

export function run(args, read = (file) => readFileSync(file, 'utf8')) {
  if (args.length !== 2) return { code: 2, lines: [USAGE] };
  const [schemaFile, recordFile] = args;
  let schema;
  let text;
  try {
    schema = JSON.parse(read(schemaFile));
  } catch {
    return { code: 2, lines: ['Cannot read the schema file. Pass the path of a JSON schema.'] };
  }
  try {
    text = read(recordFile);
  } catch {
    return { code: 2, lines: ['Cannot read the record file. Pass the path of the file that holds the record.'] };
  }
  const errors = checkSnapshot(schema, text);
  if (errors.length === 0) return { code: 0, lines: [`The record matches ${schema['x-schemaFile']}.`] };
  const names = listedNames(schema);
  const pointers = [...new Set(errors.map((error) => pointerOf(error.path, names)))];
  return { code: 1, lines: ['The record does not match the schema. Fix these fields:', ...pointers] };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = run(process.argv.slice(2));
  (result.code === 0 ? console.log : console.error)(result.lines.join('\n'));
  process.exitCode = result.code;
}
