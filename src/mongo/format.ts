// Turns BSON values into what the results grid shows: plain scalars stay as they are, BSON
// types and nested documents become mongosh-style text (`ObjectId('…')`, `{ a: 1 }`) that can be
// pasted back into a query.

type Bson = { _bsontype?: string } & Record<string, unknown>;

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;

/** mongosh-style text of any value. */
export function shellText(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (value === undefined) {
    return 'undefined';
  }
  if (typeof value === 'string') {
    return quote(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : `ISODate(${quote(value.toISOString())})`;
  }
  if (value instanceof RegExp) {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(shellText).join(', ')}]`;
  }
  if (Buffer.isBuffer(value)) {
    return `BinData(0, ${quote(value.toString('base64'))})`;
  }
  if (typeof value === 'object') {
    const bson = bsonText(value as Bson);
    if (bson !== undefined) {
      return bson;
    }
    const entries = Object.entries(value as Record<string, unknown>).map(([k, v]) => `${IDENT.test(k) ? k : quote(k)}: ${shellText(v)}`);
    return entries.length ? `{ ${entries.join(', ')} }` : '{}';
  }
  return String(value);
}

function bsonText(v: Bson): string | undefined {
  const any = v as unknown as {
    toHexString(): string;
    toString(): string;
    toNumber(): number;
    valueOf(): number;
    sub_type: number;
    buffer: Uint8Array;
    pattern: string;
    options: string;
    t: number;
    i: number;
    high: number;
    low: number;
    code: string;
  };
  switch (v._bsontype) {
    case 'ObjectId':
    case 'ObjectID':
      return `ObjectId(${quote(any.toHexString())})`;
    case 'Long':
      return `Long(${quote(any.toString())})`;
    case 'Int32':
    case 'Double':
      return String(any.valueOf());
    case 'Decimal128':
      return `Decimal128(${quote(any.toString())})`;
    case 'Timestamp':
      return `Timestamp({ t: ${any.high >>> 0}, i: ${any.low >>> 0} })`;
    case 'Binary': {
      const data = Buffer.from(any.buffer);
      if (any.sub_type === 4 && data.length === 16) {
        const hex = data.toString('hex');
        return `UUID(${quote(`${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`)})`;
      }
      return `BinData(${any.sub_type}, ${quote(data.toString('base64'))})`;
    }
    case 'BSONRegExp':
      return `/${any.pattern}/${any.options}`;
    case 'MinKey':
      return 'MinKey()';
    case 'MaxKey':
      return 'MaxKey()';
    case 'Code':
      return `Code(${quote(any.code)})`;
    case 'BSONSymbol':
      return quote(String(any.valueOf()));
    case undefined:
      return undefined;
    default:
      return String(v);
  }
}

/** What one grid cell shows: plain scalars and dates as they are, everything else as shell text. */
export function cellValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  }
  const type = (value as Bson)._bsontype;
  if (type === 'Int32' || type === 'Double') {
    return (value as { valueOf(): number }).valueOf();
  }
  if (type === 'Long') {
    const n = (value as { toNumber(): number }).toNumber();
    return Number.isSafeInteger(n) ? n : String(value);
  }
  if (type === 'Decimal128') {
    return String(value);
  }
  return shellText(value);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof RegExp) && !Buffer.isBuffer(v) && !(v as Bson)._bsontype;

/**
 * Documents as a table: one column per top-level field in order of first appearance (`_id`
 * first); values that are not documents (distinct, getCollectionNames) go in a `value` column.
 */
export function documentTable(items: unknown[]): { columns: string[]; rows: (string | number | boolean | null)[][] } {
  const columns: string[] = [];
  const seen = new Set<string>();
  const add = (k: string) => {
    if (!seen.has(k)) {
      seen.add(k);
      columns.push(k);
    }
  };
  if (items.some((d) => isPlainObject(d) && '_id' in d)) {
    add('_id');
  }
  let scalars = false;
  for (const item of items) {
    if (isPlainObject(item)) {
      Object.keys(item).forEach(add);
    } else {
      scalars = true;
    }
  }
  if (scalars) {
    add('value');
  }
  const rows = items.map((item) =>
    columns.map((c) => {
      if (isPlainObject(item)) {
        return c in item ? cellValue(item[c]) : null;
      }
      return c === 'value' ? cellValue(item) : null;
    }),
  );
  return { columns, rows };
}
