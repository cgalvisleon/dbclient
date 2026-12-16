import { DB_METHODS } from './methods';
import { Binary, Decimal128, Double, Int32, Long, MaxKey, MinKey, ObjectId, Timestamp, UUID } from 'mongodb';

// A safe subset of the mongosh language: statements are parsed, never evaluated, so a .mongodb
// file cannot run arbitrary JavaScript. Values are JavaScript literals (unquoted keys, single
// quotes, trailing commas, comments, /regex/) plus the shell's constructors (ObjectId, ISODate,
// NumberLong, …), which become BSON values for the driver.

/** One statement of a .mongodb document, with offsets into the document. */
export interface ShellChunk {
  text: string;
  start: number;
  end: number;
}

export interface MethodCall {
  method: string;
  args: unknown[];
}

export type ShellStatement =
  | { kind: 'use'; database: string }
  | { kind: 'show'; what: 'dbs' | 'collections' }
  /** `db.method(...)`; `database` is set by `db.getSiblingDB('x')`. */
  | { kind: 'db'; database?: string; call: MethodCall }
  /** `db.collection.method(...).chained(...)`. */
  | { kind: 'collection'; database?: string; collection: string; call: MethodCall; chain: MethodCall[] };

/** Syntax error at `offset` (into the document, like the chunk's `start`). */
export class ShellSyntaxError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
    this.name = 'ShellSyntaxError';
  }
}

const isSpace = (c: string) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v' || c === ' ' || c === '﻿';
const isIdentStart = (c: string) => /[A-Za-z_$]/.test(c);
const isIdentPart = (c: string) => /[A-Za-z0-9_$]/.test(c);
/** A `/` after one of these starts a regular expression; otherwise it would be a division. */
const BEFORE_REGEX = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';']);
/** A statement continues on the next line after one of these. */
const CONTINUES = new Set(['.', ',', '(', '[', '{', ':', '+', '-', '*', '=', '&', '|', '?']);

/**
 * Splits a document into statements: at `;` outside brackets, and at a line break outside
 * brackets unless the statement visibly continues (`.` at the end of the line or the start of
 * the next one, an open operator). Strings, comments and regular expressions are skipped.
 */
export function splitShell(text: string, offset = 0): ShellChunk[] {
  const chunks: ShellChunk[] = [];
  let depth = 0;
  let start = -1;
  let lastSig = -1;
  const close = () => {
    if (start >= 0 && lastSig >= start) {
      chunks.push({ text: text.slice(start, lastSig + 1), start: offset + start, end: offset + lastSig + 1 });
    }
    start = -1;
    lastSig = -1;
  };
  /** Index of the next significant character from `i` (comments and spaces skipped). */
  const nextSig = (i: number): number => {
    while (i < text.length) {
      if (isSpace(text[i])) {
        i++;
      } else if (text.startsWith('//', i)) {
        while (i < text.length && text[i] !== '\n') i++;
      } else if (text.startsWith('/*', i)) {
        const endAt = text.indexOf('*/', i + 2);
        i = endAt < 0 ? text.length : endAt + 2;
      } else {
        return i;
      }
    }
    return i;
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\n') {
      if (depth === 0 && start >= 0) {
        const n = nextSig(i);
        const prev = text[lastSig];
        if (n >= text.length || (text[n] !== '.' && !CONTINUES.has(prev))) {
          close();
        }
      }
      i++;
      continue;
    }
    if (isSpace(c)) {
      i++;
      continue;
    }
    if (text.startsWith('//', i)) {
      while (i < text.length && text[i] !== '\n') i++;
      continue;
    }
    if (text.startsWith('/*', i)) {
      const endAt = text.indexOf('*/', i + 2);
      i = endAt < 0 ? text.length : endAt + 2;
      continue;
    }
    if (start < 0) {
      if (c === ';') {
        i++;
        continue;
      }
      start = i;
    }
    if (c === '"' || c === "'" || c === '`') {
      i = skipString(text, i);
      lastSig = i - 1;
      continue;
    }
    if (c === '/' && (lastSig < start || BEFORE_REGEX.has(text[lastSig]))) {
      i = skipRegex(text, i);
      lastSig = i - 1;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') {
      depth++;
    } else if (c === ')' || c === ']' || c === '}') {
      depth = Math.max(0, depth - 1);
    } else if (c === ';' && depth === 0) {
      close();
      i++;
      continue;
    }
    lastSig = i;
    i++;
  }
  close();
  return chunks;
}

/** Index just past the string starting at `i`; an unterminated string runs to the end of its line. */
function skipString(text: string, i: number): number {
  const quote = text[i++];
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') {
      i += 2;
    } else if (c === quote) {
      return i + 1;
    } else if (c === '\n' && quote !== '`') {
      return i;
    } else {
      i++;
    }
  }
  return i;
}

/** Index just past the regular expression literal (and its flags) starting at `i`. */
function skipRegex(text: string, i: number): number {
  let inClass = false;
  i++;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '\n') {
      return i;
    }
    if (c === '[') {
      inClass = true;
    } else if (c === ']') {
      inClass = false;
    } else if (c === '/' && !inClass) {
      i++;
      while (i < text.length && /[a-z]/i.test(text[i])) i++;
      return i;
    }
    i++;
  }
  return i;
}

/** Parses one statement (a chunk from `splitShell`); `offset` is where it starts in the document. */
export function parseStatement(text: string, offset = 0): ShellStatement {
  return new Parser(text, offset).statement();
}

/** Parses a value literal (`{ a: 1 }`, `[1, 2]`, `ObjectId('…')`); for tests and the value viewer. */
export function parseValue(text: string): unknown {
  const p = new Parser(text, 0);
  const value = p.value();
  p.end();
  return value;
}

class Parser {
  private pos = 0;

  constructor(
    private readonly src: string,
    private readonly base: number,
  ) {}

  private fail(message: string, at = this.pos): never {
    throw new ShellSyntaxError(message, this.base + at);
  }

  private ws(): void {
    for (;;) {
      const c = this.src[this.pos];
      if (c !== undefined && isSpace(c)) {
        this.pos++;
      } else if (this.src.startsWith('//', this.pos)) {
        while (this.pos < this.src.length && this.src[this.pos] !== '\n') this.pos++;
      } else if (this.src.startsWith('/*', this.pos)) {
        const end = this.src.indexOf('*/', this.pos + 2);
        this.pos = end < 0 ? this.src.length : end + 2;
      } else {
        return;
      }
    }
  }

  private peek(): string {
    this.ws();
    return this.src[this.pos] ?? '';
  }

  private eat(c: string): boolean {
    if (this.peek() === c) {
      this.pos++;
      return true;
    }
    return false;
  }

  private expect(c: string): void {
    if (!this.eat(c)) {
      this.fail(this.pos >= this.src.length ? `Expected "${c}" but the statement ended` : `Expected "${c}" but found "${this.src[this.pos]}"`);
    }
  }

  private ident(what = 'a name'): string {
    this.ws();
    const start = this.pos;
    if (!isIdentStart(this.src[this.pos] ?? '')) {
      this.fail(`Expected ${what}`);
    }
    while (this.pos < this.src.length && isIdentPart(this.src[this.pos])) this.pos++;
    return this.src.slice(start, this.pos);
  }

  /** Rest of the line as a bare word (`use my-db`), or a quoted string. */
  private word(what: string): string {
    const c = this.peek();
    if (c === '"' || c === "'" || c === '`') {
      return this.string();
    }
    const start = this.pos;
    while (this.pos < this.src.length && !isSpace(this.src[this.pos]) && this.src[this.pos] !== ';') this.pos++;
    if (start === this.pos) {
      this.fail(`Expected ${what}`);
    }
    return this.src.slice(start, this.pos);
  }

  end(): void {
    this.ws();
    this.eat(';');
    if (this.peek()) {
      this.fail(`Unexpected "${this.src.slice(this.pos, this.pos + 20).split('\n')[0]}"`);
    }
  }

  statement(): ShellStatement {
    this.ws();
    const head = this.ident('a statement (db.…, use or show)');
    let statement: ShellStatement;
    if (head === 'use') {
      statement = { kind: 'use', database: this.word('a database name') };
    } else if (head === 'show') {
      const what = this.word('dbs or collections').toLowerCase();
      if (what === 'dbs' || what === 'databases') {
        statement = { kind: 'show', what: 'dbs' };
      } else if (what === 'collections' || what === 'tables') {
        statement = { kind: 'show', what: 'collections' };
      } else {
        this.fail(`"show ${what}" is not supported; use show dbs or show collections`);
      }
    } else if (head === 'db') {
      statement = this.dbExpression();
    } else {
      this.fail(`Statements start with db., use or show (found "${head}")`, this.pos - head.length);
    }
    this.end();
    return statement;
  }

  private dbExpression(): ShellStatement {
    let database: string | undefined;
    const path: string[] = [];
    for (;;) {
      if (this.eat('[')) {
        path.push(this.stringValue('a collection name'));
        this.expect(']');
      } else if (this.eat('.')) {
        const name = this.ident('a collection or method name');
        if (this.peek() !== '(') {
          path.push(name);
          continue;
        }
        const args = this.args();
        if (!path.length && name === 'getSiblingDB') {
          database = this.oneString(args, 'db.getSiblingDB()');
          continue;
        }
        if (!path.length && (name === 'getCollection' || name === 'getMongo')) {
          if (name === 'getMongo') {
            this.fail('db.getMongo() is not supported');
          }
          path.push(this.oneString(args, 'db.getCollection()'));
          continue;
        }
        if (!path.length) {
          return { kind: 'db', database, call: { method: name, args } };
        }
        const chain: MethodCall[] = [];
        while (this.peek() === '.') {
          this.pos++;
          const method = this.ident('a method name');
          if (this.peek() !== '(') {
            this.fail(`Expected "(" after .${method}`);
          }
          chain.push({ method, args: this.args() });
        }
        return { kind: 'collection', database, collection: path.join('.'), call: { method: name, args }, chain };
      } else {
        const c = this.peek();
        this.fail(c ? `Unexpected "${c}"` : path.length ? `Expected a method call such as db.${path.join('.')}.find()` : 'Expected db.<collection>.<method>(…) or db.<method>(…)');
      }
    }
  }

  private oneString(args: unknown[], what: string): string {
    if (args.length !== 1 || typeof args[0] !== 'string') {
      this.fail(`${what} takes one string`);
    }
    return args[0] as string;
  }

  private args(): unknown[] {
    this.expect('(');
    const args: unknown[] = [];
    while (!this.eat(')')) {
      args.push(this.value());
      if (!this.eat(',')) {
        this.expect(')');
        break;
      }
    }
    return args;
  }

  private stringValue(what: string): string {
    const c = this.peek();
    if (c !== '"' && c !== "'" && c !== '`') {
      this.fail(`Expected ${what} in quotes`);
    }
    return this.string();
  }

  value(): unknown {
    const c = this.peek();
    if (c === '{') {
      return this.object();
    }
    if (c === '[') {
      return this.array();
    }
    if (c === '"' || c === "'" || c === '`') {
      return this.string();
    }
    if (c === '/') {
      return this.regex();
    }
    if (c === '-' || c === '+' || c === '.' || /[0-9]/.test(c)) {
      return this.number();
    }
    if (isIdentStart(c)) {
      return this.identValue();
    }
    this.fail(c ? `Unexpected "${c}"` : 'Expected a value but the statement ended');
  }

  private object(): Record<string, unknown> {
    this.expect('{');
    const out: Record<string, unknown> = {};
    while (!this.eat('}')) {
      const c = this.peek();
      let key: string;
      if (c === '"' || c === "'" || c === '`') {
        key = this.string();
      } else if (/[0-9]/.test(c)) {
        key = String(this.number());
      } else {
        key = this.ident('a key');
      }
      this.expect(':');
      out[key] = this.value();
      if (!this.eat(',')) {
        this.expect('}');
        break;
      }
    }
    return out;
  }

  private array(): unknown[] {
    this.expect('[');
    const out: unknown[] = [];
    while (!this.eat(']')) {
      out.push(this.value());
      if (!this.eat(',')) {
        this.expect(']');
        break;
      }
    }
    return out;
  }

  private string(): string {
    this.ws();
    const start = this.pos;
    const quote = this.src[this.pos++];
    let out = '';
    while (this.pos < this.src.length) {
      const c = this.src[this.pos++];
      if (c === quote) {
        return out;
      }
      if (c === '\n' && quote !== '`') {
        break;
      }
      if (quote === '`' && c === '$' && this.src[this.pos] === '{') {
        this.fail('Template literals with ${…} are not supported', this.pos - 1);
      }
      if (c !== '\\') {
        out += c;
        continue;
      }
      const e = this.src[this.pos++];
      switch (e) {
        case 'n': out += '\n'; break;
        case 't': out += '\t'; break;
        case 'r': out += '\r'; break;
        case 'b': out += '\b'; break;
        case 'f': out += '\f'; break;
        case 'v': out += '\v'; break;
        case '0': out += '\0'; break;
        case 'x': {
          const hex = this.src.slice(this.pos, this.pos + 2);
          if (!/^[0-9a-f]{2}$/i.test(hex)) this.fail('Invalid \\x escape', this.pos - 2);
          out += String.fromCharCode(parseInt(hex, 16));
          this.pos += 2;
          break;
        }
        case 'u': {
          let hex: string;
          if (this.src[this.pos] === '{') {
            const end = this.src.indexOf('}', this.pos);
            hex = this.src.slice(this.pos + 1, end);
            this.pos = end + 1;
          } else {
            hex = this.src.slice(this.pos, this.pos + 4);
            this.pos += 4;
          }
          if (!/^[0-9a-f]{1,6}$/i.test(hex)) this.fail('Invalid \\u escape', this.pos - 2);
          out += String.fromCodePoint(parseInt(hex, 16));
          break;
        }
        case '\n': break;
        case undefined: break;
        default: out += e;
      }
    }
    this.fail('Unterminated string', start);
  }

  private number(): number {
    this.ws();
    const m = /^[+-]?(?:0x[0-9a-f]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|Infinity)/i.exec(this.src.slice(this.pos));
    if (!m) {
      this.fail('Expected a number');
    }
    this.pos += m[0].length;
    const text = m[0];
    if (/0x/i.test(text)) {
      const sign = text.startsWith('-') ? -1 : 1;
      return sign * parseInt(text.replace(/^[+-]/, ''), 16);
    }
    return Number(text);
  }

  private regex(): RegExp {
    this.ws();
    const start = this.pos;
    const end = skipRegex(this.src, this.pos);
    const literal = this.src.slice(start, end);
    const m = /^\/((?:\\.|[^\\])*)\/([a-z]*)$/is.exec(literal);
    if (!m) {
      this.fail('Unterminated regular expression', start);
    }
    this.pos = end;
    try {
      return new RegExp(m[1], m[2]);
    } catch (err) {
      this.fail((err as Error).message, start);
    }
  }

  private identValue(): unknown {
    const start = this.pos;
    let name = this.ident();
    if (name === 'new') {
      name = this.ident('a constructor after new');
    }
    switch (name) {
      case 'true': return true;
      case 'false': return false;
      case 'null': return null;
      case 'undefined': return undefined;
      case 'Infinity': return Infinity;
      case 'NaN': return NaN;
      case 'MinKey':
      case 'MaxKey':
        if (this.peek() === '(') this.args();
        return name === 'MinKey' ? new MinKey() : new MaxKey();
    }
    if (this.peek() !== '(') {
      this.fail(`Unknown name "${name}"; values are literals or constructors such as ObjectId('…')`, start);
    }
    const args = this.args();
    try {
      return construct(name, args);
    } catch (err) {
      if (err instanceof ShellSyntaxError) {
        throw err;
      }
      this.fail(`${name}(): ${(err as Error).message}`, start);
    }
  }
}

const str = (v: unknown, what: string): string => {
  if (typeof v !== 'string' && typeof v !== 'number') {
    throw new Error(`expected ${what}`);
  }
  return String(v);
};

/** The shell's constructors, as BSON values. */
function construct(name: string, args: unknown[]): unknown {
  switch (name) {
    case 'ObjectId':
    case 'ObjectID':
      return args.length ? new ObjectId(str(args[0], 'a 24-character hex string')) : new ObjectId();
    case 'ISODate':
    case 'Date': {
      if (!args.length) {
        return new Date();
      }
      const date = args.length > 1 ? new Date(...(args as [number, number])) : new Date(args[0] as string | number);
      if (Number.isNaN(date.getTime())) {
        throw new Error(`invalid date ${JSON.stringify(args[0])}`);
      }
      return date;
    }
    case 'NumberInt':
    case 'Int32':
      return new Int32(Number(str(args[0] ?? 0, 'a number')));
    case 'NumberLong':
    case 'Long':
      return Long.fromString(str(args[0] ?? 0, 'a number'));
    case 'NumberDecimal':
    case 'Decimal128':
      return Decimal128.fromString(str(args[0] ?? '0', 'a number'));
    case 'Double':
      return new Double(Number(str(args[0] ?? 0, 'a number')));
    case 'Timestamp': {
      const [a, b] = args;
      if (a && typeof a === 'object') {
        const { t, i } = a as { t: number; i: number };
        return new Timestamp({ t: Number(t), i: Number(i) });
      }
      return new Timestamp({ t: Number(a ?? 0), i: Number(b ?? 0) });
    }
    case 'UUID':
      return args.length ? new UUID(str(args[0], 'a UUID string')) : new UUID();
    case 'BinData':
      return new Binary(Buffer.from(str(args[1], 'base64 data'), 'base64'), Number(args[0]));
    case 'HexData':
      return new Binary(Buffer.from(str(args[1], 'hex data'), 'hex'), Number(args[0]));
    case 'RegExp':
      return new RegExp(str(args[0], 'a pattern'), args[1] === undefined ? undefined : str(args[1], 'flags'));
  }
  throw new Error('is not supported');
}

/** Statements that remove data or whole collections; they ask first. */
export function dangerousStatement(s: ShellStatement): string | undefined {
  if (s.kind === 'db' && s.call.method === 'dropDatabase') {
    return 'db.dropDatabase()';
  }
  if (s.kind !== 'collection') {
    return undefined;
  }
  const method = s.call.method;
  if (method === 'drop' || method === 'dropIndexes') {
    return `db.${s.collection}.${method}()`;
  }
  const filter = s.call.args[0];
  const empty = filter === undefined || (filter && typeof filter === 'object' && !Array.isArray(filter) && !Object.keys(filter).length);
  if ((method === 'deleteMany' || method === 'remove' || method === 'updateMany') && empty) {
    return `db.${s.collection}.${method}({})`;
  }
  return undefined;
}

/** Statements of the editor to run: the whole file, the selection, or the one at the cursor. */
export function chunksToRun(text: string, mode: 'file' | { from: number; to: number }): ShellChunk[] {
  const chunks = splitShell(text);
  if (mode === 'file') {
    return chunks;
  }
  if (mode.from !== mode.to) {
    return chunks.filter((c) => c.end > mode.from && c.start < mode.to);
  }
  // The statement under the cursor, else the last one that ends before it (cursor after a `;`).
  const at = chunks.find((c) => mode.from >= c.start && mode.from <= c.end);
  if (at) {
    return [at];
  }
  const before = chunks.filter((c) => c.end <= mode.from).pop();
  return before ? [before] : [];
}

/** `db.orders` for plain names, `db.getCollection('my-orders')` otherwise (or when it clashes with a db method). */
export function collectionExpression(name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) && !DB_METHODS.includes(name) && name !== 'getCollection' && name !== 'getSiblingDB'
    ? `db.${name}`
    : `db.getCollection('${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}')`;
}
