const KEYWORDS = new Set([
  '$schema',
  '$defs',
  '$ref',
  'title',
  'description',
  'x-maxFileBytes',
  'x-schemaFile',
  'type',
  'enum',
  'format',
  'pattern',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'items',
  'minItems',
  'maxItems',
  'properties',
  'required',
  'additionalProperties',
  'propertyNames',
]);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const PATTERNS = new Map([
  ['^(?![a-z0-9-]*[0-9a-f]{20})[a-z0-9-]{1,40}$', /^(?![a-z0-9-]*[0-9a-f]{20})[a-z0-9-]{1,40}$/u],
  ['^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$', /^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$/u],
  ['^(?![a-z0-9/-]*[0-9a-f]{20})[a-z0-9-]{1,40}/[a-z0-9-]{1,40}$', /^(?![a-z0-9/-]*[0-9a-f]{20})[a-z0-9-]{1,40}\/[a-z0-9-]{1,40}$/u],
  ['^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$', /^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$/u],
  ['^(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}/[a-z][a-z0-9-]{0,39}$', /^(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}\/[a-z][a-z0-9-]{0,39}$/u],
  ['^(?![\\s\\S]*(ghp_|github_pat_|-----BEGIN|/home/|/Users/|~/))', /^(?![\s\S]*(ghp_|github_pat_|-----BEGIN|\/home\/|\/Users\/|~\/))/u],
  ['^(?![\\s\\S]*(ghp_|github_pat_|-----BEGIN|/home/|/Users/|~/|@))', /^(?![\s\S]*(ghp_|github_pat_|-----BEGIN|\/home\/|\/Users\/|~\/|@))/u],
  ['^([0-9a-f]{40}|unknown)$', /^([0-9a-f]{40}|unknown)$/u],
  ['^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z|none|unknown)$', /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z|none|unknown)$/u],
  ['^(none|unknown)$', /^(none|unknown)$/u],
  ['^[0-9]+$', /^[0-9]+$/u],
  ['^[0-9a-f]{8}$', /^[0-9a-f]{8}$/u],
  ['^[A-Z]{3}$', /^[A-Z]{3}$/u],
  ['^[^/]+$', /^[^/]+$/u],
  ['^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z$', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/u],
  ['^https://github\\.com/[^\\s]+/(issues|pull)/[0-9]+$', /^https:\/\/github\.com\/[^\s]+\/(issues|pull)\/[0-9]+$/u],
  ['^https://github\\.com/(corekraft/kore)/(issues|pull)/[0-9]+$', /^https:\/\/github\.com\/(corekraft\/kore)\/(issues|pull)\/[0-9]+$/u],
  ['^https://github\\.com/corekraft/kore/(issues|pull)/[0-9]+$', /^https:\/\/github\.com\/corekraft\/kore\/(issues|pull)\/[0-9]+$/u],
  ['^https://github\\.com/corekraft/kore/actions/runs/[0-9]+$', /^https:\/\/github\.com\/corekraft\/kore\/actions\/runs\/[0-9]+$/u],
  ['^https://github\\.com/corekraft/kore/pull/[0-9]+$', /^https:\/\/github\.com\/corekraft\/kore\/pull\/[0-9]+$/u],
  ['^unknown$', /^unknown$/u],
]);

export function literalFor(pattern) {
  return PATTERNS.get(pattern);
}

function unlistedPatternError(pattern) {
  let inClass = false;
  let openGroups = 0;
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '\\') {
      if (index + 1 >= pattern.length) {
        return new SyntaxError(`Invalid regular expression: /${pattern}/u: \\ at end of pattern`);
      }
      index += 1;
      continue;
    }
    if (inClass) {
      if (char === ']') inClass = false;
      continue;
    }
    if (char === '[') {
      inClass = true;
    } else if (char === '(') {
      openGroups += 1;
    } else if (char === ')' && openGroups > 0) {
      openGroups -= 1;
    }
  }
  if (inClass) {
    return new SyntaxError(`Invalid regular expression: /${pattern}/u: Unterminated character class`);
  }
  if (openGroups > 0) {
    return new SyntaxError(`Invalid regular expression: /${pattern}/u: Unterminated group`);
  }
  return new SyntaxError(
    `Invalid regular expression: /${pattern}/u: check.mjs has no literal for this pattern. Add the pattern and its literal to PATTERNS in schema/check.mjs.`,
  );
}

function matchesPattern(pattern, value) {
  const literal = literalFor(pattern);
  if (literal !== undefined) return literal.test(value);
  throw unlistedPatternError(pattern);
}

const FORMATS = {
  date: (value) => isCalendarDate(value),
  'date-time': (value) => DATE_TIME.test(value) && isCalendarDate(value.slice(0, 10)) && !Number.isNaN(Date.parse(value)),
};

function isCalendarDate(text) {
  if (!DATE.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const TYPES = {
  string: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  integer: (value) => Number.isInteger(value),
  boolean: (value) => typeof value === 'boolean',
  null: (value) => value === null,
  object: isObject,
  array: (value) => Array.isArray(value),
};

const REF_PREFIX = '#/$defs/';
const DEFAULT_SCHEMA_FILE = 'schema/snapshot.schema.json';

function sizeName(bytes) {
  return bytes % 1024 === 0 ? `${bytes / 1024} KiB` : `${bytes} bytes`;
}

export function checkSnapshot(schema, text) {
  const cap = schema['x-maxFileBytes'];
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > cap) {
    return [{ path: '$', message: `The document is ${bytes} bytes, over the ${cap}-byte cap (${sizeName(cap)}). Remove what the layout does not need.` }];
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return [{ path: '$', message: `The document is not JSON: ${error.message}. Fix the syntax.` }];
  }
  const errors = [];
  visit(schema, value, '$', schema, errors);
  return errors;
}

export function unsupportedKeywords(schema) {
  const found = [];
  findUnsupported(schema, '$', schema, found);
  return found;
}

function findUnsupported(node, path, root, found) {
  if (!isObject(node)) return;
  for (const key of Object.keys(node)) {
    if (!KEYWORDS.has(key)) found.push(`${path} uses ${key}, which the checker does not read`);
  }
  if (node.$ref !== undefined && resolveRef(node.$ref, root) === undefined) {
    found.push(`${path} refers to ${node.$ref}, which is not a definition`);
  }
  if (node.format !== undefined && FORMATS[node.format] === undefined) {
    found.push(`${path} uses format ${node.format}, which the checker does not read`);
  }
  for (const [name, child] of Object.entries(node.properties ?? {})) {
    findUnsupported(child, `${path}.properties.${name}`, root, found);
  }
  for (const [name, child] of Object.entries(node.$defs ?? {})) {
    findUnsupported(child, `${path}.$defs.${name}`, root, found);
  }
  for (const keyword of ['additionalProperties', 'items', 'propertyNames']) {
    findUnsupported(node[keyword], `${path}.${keyword}`, root, found);
  }
}

function visit(node, value, path, root, errors) {
  if (node.$ref !== undefined) {
    visit(resolveRef(node.$ref, root), value, path, root, errors);
    return;
  }
  if (node.type !== undefined && !matchesType(node.type, value)) {
    errors.push({ path, message: `${path} should be ${[].concat(node.type).join(' or ')}, but it is ${describe(value)}.` });
    return;
  }
  if (node.enum !== undefined && !node.enum.some((member) => sameValue(member, value))) {
    errors.push({ path, message: `${path} is ${describe(value)}, which is not one of ${node.enum.map(describe).join(', ')}.` });
  }
  if (typeof value === 'string') checkString(node, value, path, errors);
  if (typeof value === 'number') checkNumber(node, value, path, errors);
  if (Array.isArray(value)) checkArray(node, value, path, root, errors);
  if (isObject(value)) checkObject(node, value, path, root, errors);
}

function checkString(node, value, path, errors) {
  const length = [...value].length;
  if (node.minLength !== undefined && length < node.minLength) {
    errors.push({ path, message: `${path} is ${length} characters, under the ${node.minLength}-character minimum.` });
  }
  if (node.maxLength !== undefined && length > node.maxLength) {
    errors.push({ path, message: `${path} is ${length} characters, over the ${node.maxLength}-character limit. Shorten it.` });
  }
  if (node.pattern !== undefined && !matchesPattern(node.pattern, value)) {
    errors.push({ path, message: `${path} does not match ${node.pattern}.` });
  }
  if (node.format !== undefined && !FORMATS[node.format](value)) {
    errors.push({ path, message: `${path} is not a ${node.format} string.` });
  }
}

function checkNumber(node, value, path, errors) {
  if (node.minimum !== undefined && value < node.minimum) {
    errors.push({ path, message: `${path} is ${value}, under the minimum ${node.minimum}.` });
  }
  if (node.maximum !== undefined && value > node.maximum) {
    errors.push({ path, message: `${path} is ${value}, over the maximum ${node.maximum}.` });
  }
}

function checkArray(node, value, path, root, errors) {
  if (node.minItems !== undefined && value.length < node.minItems) {
    errors.push({ path, message: `${path} has ${value.length} items, under the ${node.minItems}-item minimum.` });
  }
  if (node.maxItems !== undefined && value.length > node.maxItems) {
    errors.push({ path, message: `${path} has ${value.length} items, over the ${node.maxItems}-item limit.` });
  }
  if (node.items !== undefined) {
    value.forEach((item, index) => visit(node.items, item, `${path}[${index}]`, root, errors));
  }
}

function checkObject(node, value, path, root, errors) {
  for (const name of node.required ?? []) {
    if (!Object.hasOwn(value, name)) {
      errors.push({ path, message: `${name} is required, but ${path} has no ${name}. Add it.` });
    }
  }
  const properties = node.properties ?? {};
  for (const [name, child] of Object.entries(value)) {
    const childPath = `${path}.${name}`;
    if (node.propertyNames !== undefined) visit(node.propertyNames, name, childPath, root, errors);
    if (Object.hasOwn(properties, name)) {
      visit(properties[name], child, childPath, root, errors);
    } else if (node.additionalProperties === false) {
      errors.push({ path: childPath, message: `${childPath} is an unknown field. Remove it; the layout is in ${root['x-schemaFile'] ?? DEFAULT_SCHEMA_FILE}.` });
    } else if (isObject(node.additionalProperties)) {
      visit(node.additionalProperties, child, childPath, root, errors);
    }
  }
  checkLaneDomain(node, value, path, root, errors);
}

function checkLaneDomain(node, value, path, root, errors) {
  if (node !== root.$defs?.laneDomain) return;
  if (typeof value.domain !== 'string' || !Array.isArray(value.capabilities)) return;
  value.capabilities.forEach((capability, index) => {
    if (!isObject(capability) || typeof capability.id !== 'string') return;
    if (capability.id.startsWith(`${value.domain}/`)) return;
    const idPath = `${path}.capabilities[${index}].id`;
    errors.push({ path: idPath, message: `${idPath} the capability id must start with the domain of its lane and a slash.` });
  });
}

function resolveRef(ref, root) {
  if (!ref.startsWith(REF_PREFIX)) return undefined;
  return root.$defs?.[ref.slice(REF_PREFIX.length)];
}

function matchesType(type, value) {
  return [].concat(type).some((name) => TYPES[name](value));
}

function sameValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function describe(value) {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
