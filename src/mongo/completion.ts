// What .mongodb completion offers where; pure so it is unit-tested without VS Code.

/** Query, update and aggregation operators offered after `$`. */
export const MONGO_OPERATORS = [
  // query
  'eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'and', 'or', 'nor', 'not', 'exists', 'type', 'regex', 'options', 'expr',
  'elemMatch', 'size', 'all', 'mod', 'text', 'search', 'where', 'jsonSchema', 'near', 'geoWithin', 'geoIntersects',
  // update
  'set', 'unset', 'inc', 'mul', 'min', 'max', 'rename', 'setOnInsert', 'currentDate', 'push', 'pull', 'pullAll', 'pop',
  'addToSet', 'each', 'position', 'slice', 'sort',
  // aggregation stages
  'match', 'project', 'group', 'limit', 'skip', 'unwind', 'lookup', 'addFields', 'count', 'facet', 'bucket', 'sortByCount',
  'replaceRoot', 'replaceWith', 'merge', 'out', 'sample', 'unionWith', 'densify', 'fill', 'setWindowFields', 'graphLookup',
  // aggregation expressions
  'sum', 'avg', 'first', 'last', 'concat', 'substr', 'toLower', 'toUpper', 'dateToString', 'cond', 'ifNull', 'switch',
  'arrayElemAt', 'filter', 'map', 'reduce', 'toString', 'toInt', 'toDate', 'objectToArray', 'mergeObjects',
];

export const TOP = ['db', 'use', 'show dbs', 'show collections'];
export const CONSTRUCTORS = ['ObjectId', 'ISODate', 'NumberLong', 'NumberInt', 'NumberDecimal', 'UUID', 'Timestamp', 'BinData'];

/** What the text before the cursor asks for. */
export function mongoCompletionContext(before: string):
  | { kind: 'top' }
  | { kind: 'dbMember'; typed: string }
  | { kind: 'collectionMethod'; typed: string }
  | { kind: 'cursorMethod'; typed: string }
  | { kind: 'operator'; typed: string }
  | { kind: 'value'; typed: string }
  | { kind: 'database'; typed: string }
  | undefined {
  let m: RegExpExecArray | null;
  if ((m = /^\s*use\s+([\w-]*)$/.exec(before))) {
    return { kind: 'database', typed: m[1] };
  }
  if ((m = /(?:^|[^\w$.])db\.([\w$]*)$/.exec(before))) {
    return { kind: 'dbMember', typed: m[1] };
  }
  if ((m = /(?:^|[^\w$.])db\.(?:[\w$]+(?:\.[\w$]+)*|getCollection\(\s*(["'])[^"']*\1\s*\)|\[\s*(["'])[^"']*\2\s*\])\.([\w$]*)$/.exec(before))) {
    return { kind: 'collectionMethod', typed: m[3] };
  }
  if ((m = /\)\s*\.([\w$]*)$/.exec(before))) {
    return { kind: 'cursorMethod', typed: m[1] };
  }
  if ((m = /\$([\w]*)$/.exec(before))) {
    return { kind: 'operator', typed: m[1] };
  }
  if (/^\s*\w*$/.test(before)) {
    return { kind: 'top' };
  }
  if ((m = /[:(,[]\s*([A-Za-z]*)$/.exec(before))) {
    return { kind: 'value', typed: m[1] };
  }
  return undefined;
}
