import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const USAGE = 'Usage: node check-factory-redaction.mjs [--host-rules] <record-file>';
const HOST_RULES = '--host-rules';
const CLEAN = 'The factory record holds no owner name and no token-shaped string.';
const REFUSED = 'The factory record holds an owner name or a token-shaped string. Fix these fields:';

export const OWNER_NAMES = ['jun jose', 'junners'];
export const TOKEN_SHAPES = [
  /\bgh[opsur]_[A-Za-z0-9]{8,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/,
  /[A-Za-z0-9+/_=-]{32,}/,
];

const FULL_NAMES = OWNER_NAMES.filter((name) => name.includes(' '));
const JOINED_NAMES = FULL_NAMES.map((name) => name.replaceAll(' ', ''));
const NAME_PARTS = FULL_NAMES.flatMap((name) => name.split(' '));
const HOST_TOKEN_SHAPES = [
  /\bhv[sb]\.[A-Za-z0-9_-]{8,}/,
  /\bxox[a-z]-[A-Za-z0-9-]{8,}/,
  /\bASIA[0-9A-Z]{16}\b/,
  /\bbearer[\s:=]+\S/i,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY/,
  /(?:password|secret|token|api[_-]?key)["']?\s*[:=]/i,
  /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}\b/,
  /\bfd7a:115c:a1e0:/i,
  /\bsk-[A-Za-z0-9_-]{8,}/,
];

function leaksHostForm(value) {
  const lower = value.toLowerCase();
  const words = lower.split(/[^\p{L}]+/u);
  return (
    JOINED_NAMES.some((name) => lower.includes(name)) ||
    NAME_PARTS.some((part) => words.includes(part)) ||
    HOST_TOKEN_SHAPES.some((shape) => shape.test(value))
  );
}

function leaksIdentity(value, hostRules) {
  if (typeof value !== 'string') return false;
  const lower = value.toLowerCase();
  return (
    OWNER_NAMES.some((name) => lower.includes(name)) ||
    TOKEN_SHAPES.some((shape) => shape.test(value)) ||
    (hostRules && leaksHostForm(value))
  );
}

function refusedPointers(list, field, path, hostRules) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item, index) => (leaksIdentity(item?.[field], hostRules) ? [`${path}[${index}].${field}`] : []));
}

function pointersIn(text, hostRules) {
  let record;
  try {
    record = JSON.parse(text);
  } catch {
    return ['$'];
  }
  return [
    ...refusedPointers(record?.owner, 'text', '$.owner', hostRules),
    ...refusedPointers(record?.totals?.terminals, 'host', '$.totals.terminals', hostRules),
  ];
}

export function run(args, read = (file) => readFileSync(file, 'utf8')) {
  const hostRules = args[0] === HOST_RULES;
  const files = hostRules ? args.slice(1) : args;
  if (files.length !== 1) return { code: 2, lines: [USAGE] };
  let text;
  try {
    text = read(files[0]);
  } catch {
    return { code: 2, lines: ['Cannot read the record file. Pass the path of the file that holds the record.'] };
  }
  const pointers = pointersIn(text, hostRules);
  if (pointers.length === 0) return { code: 0, lines: [CLEAN] };
  return { code: 1, lines: [REFUSED, ...pointers] };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = run(process.argv.slice(2));
  const stream = result.code === 0 ? process.stdout : process.stderr;
  stream.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.code;
}
