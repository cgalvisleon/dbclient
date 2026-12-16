import { describe, expect, it } from 'vitest';
import { Decimal128, Int32, Long, ObjectId, Timestamp, UUID } from 'mongodb';
import { chunksToRun, collectionExpression, dangerousStatement, parseStatement, parseValue, ShellSyntaxError, splitShell } from '../../src/mongo/shell';
import { cellValue, documentTable, shellText } from '../../src/mongo/format';
import { mongoUriHosts, withMongoAddress } from '../../src/drivers/mongoUri';
import { mongoCompletionContext } from '../../src/mongo/completion';

const texts = (src: string) => splitShell(src).map((c) => c.text);

describe('splitShell', () => {
  it('splits on semicolons and on line breaks between statements', () => {
    expect(texts('use shop; db.orders.find()\ndb.users.countDocuments()\n\nshow collections')).toEqual([
      'use shop',
      'db.orders.find()',
      'db.users.countDocuments()',
      'show collections',
    ]);
  });

  it('keeps multi-line statements and chained calls on following lines together', () => {
    const src = 'db.orders.find({\n  status: "open",\n})\n  .sort({ at: -1 })\n  .limit(5)\ndb.x.drop()';
    expect(texts(src)).toEqual(['db.orders.find({\n  status: "open",\n})\n  .sort({ at: -1 })\n  .limit(5)', 'db.x.drop()']);
  });

  it('skips comments, strings with ; and newlines-looking text, and regex literals', () => {
    const src = '// header; not a statement\ndb.a.find({ n: "x;y" }) /* c; */\ndb.b.find({ n: /a;b\\/c/i })';
    expect(texts(src)).toEqual(['db.a.find({ n: "x;y" })', 'db.b.find({ n: /a;b\\/c/i })']);
  });

  it('reports document offsets', () => {
    const src = '  db.a.find()\n\ndb.b.find()';
    const [a, b] = splitShell(src, 10);
    expect([a.start, a.end, b.start, b.end]).toEqual([12, 23, 25, 36]);
  });
});

describe('parseStatement', () => {
  it('parses collection calls with chained cursor methods', () => {
    const s = parseStatement("db.orders.find({ status: 'open', total: { $gt: 10.5 } }, { _id: 0 }).sort({ at: -1 }).limit(20)");
    expect(s).toEqual({
      kind: 'collection',
      database: undefined,
      collection: 'orders',
      call: { method: 'find', args: [{ status: 'open', total: { $gt: 10.5 } }, { _id: 0 }] },
      chain: [
        { method: 'sort', args: [{ at: -1 }] },
        { method: 'limit', args: [20] },
      ],
    });
  });

  it('names collections with dots, getCollection, brackets and getSiblingDB', () => {
    expect(parseStatement('db.system.users.find()')).toMatchObject({ collection: 'system.users', call: { method: 'find' } });
    expect(parseStatement("db.getCollection('my-orders').countDocuments({})")).toMatchObject({ collection: 'my-orders', call: { method: 'countDocuments' } });
    expect(parseStatement('db["a b"].findOne()')).toMatchObject({ collection: 'a b' });
    expect(parseStatement("db.getSiblingDB('logs').events.find()")).toMatchObject({ database: 'logs', collection: 'events' });
  });

  it('parses db methods, use and show', () => {
    expect(parseStatement('db.getCollectionNames()')).toEqual({ kind: 'db', database: undefined, call: { method: 'getCollectionNames', args: [] } });
    expect(parseStatement('db.runCommand({ ping: 1 });')).toMatchObject({ kind: 'db', call: { method: 'runCommand', args: [{ ping: 1 }] } });
    expect(parseStatement('use my-db')).toEqual({ kind: 'use', database: 'my-db' });
    expect(parseStatement('show dbs')).toEqual({ kind: 'show', what: 'dbs' });
    expect(parseStatement('show tables')).toEqual({ kind: 'show', what: 'collections' });
  });

  it('rejects anything that is not a shell statement, with the offset of the problem', () => {
    expect(() => parseStatement('require("fs").rmSync("/")')).toThrow(/start with db\., use or show/);
    expect(() => parseStatement('db.a.find({ x: process.env })')).toThrow(/Unknown name "process"/);
    expect(() => parseStatement('db.a.find({ x: `${1}` })')).toThrow(/Template literals/);
    try {
      parseStatement('db.a.find({ x: 1 ', 100);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ShellSyntaxError);
      expect((err as ShellSyntaxError).offset).toBe(117);
      expect((err as Error).message).toMatch(/Expected "}"/);
    }
    expect(() => parseStatement('db.a.find() db.b.find()')).toThrow(/Unexpected "db\.b\.find\(\)"/);
  });
});

describe('parseValue', () => {
  it('reads relaxed JavaScript literals', () => {
    expect(parseValue("{ a: 1, 'b': \"two\", $in: [1, -2.5e3, 0x10,], nested: { ok: true, no: null }, }")).toEqual({
      a: 1,
      b: 'two',
      $in: [1, -2500, 16],
      nested: { ok: true, no: null },
    });
    expect(parseValue("'it\\'s\\n\\u00e9'")).toBe("it's\né");
    expect(parseValue('/^ab+c$/i')).toEqual(/^ab+c$/i);
  });

  it('builds BSON values from the shell constructors', () => {
    const v = parseValue(
      "{ id: ObjectId('64b7f0a2c2a4f1a2b3c4d5e6'), at: ISODate('2024-01-02T03:04:05Z'), d: new Date(0), l: NumberLong('9007199254740993'), i: NumberInt(5), dec: NumberDecimal('1.10'), ts: Timestamp({ t: 10, i: 2 }), u: UUID('3b241101-e2bb-4255-8caf-4136c566a962') }",
    ) as Record<string, unknown>;
    expect(v.id).toBeInstanceOf(ObjectId);
    expect((v.id as ObjectId).toHexString()).toBe('64b7f0a2c2a4f1a2b3c4d5e6');
    expect(v.at).toEqual(new Date('2024-01-02T03:04:05Z'));
    expect(v.d).toEqual(new Date(0));
    expect(v.l).toBeInstanceOf(Long);
    expect(String(v.l)).toBe('9007199254740993');
    expect(v.i).toBeInstanceOf(Int32);
    expect(v.dec).toBeInstanceOf(Decimal128);
    expect(v.ts).toBeInstanceOf(Timestamp);
    expect(shellText(v.u)).toBe("UUID('3b241101-e2bb-4255-8caf-4136c566a962')");
    expect(() => parseValue("ObjectId('nope')")).toThrow(/ObjectId\(\)/);
    expect(() => parseValue("ISODate('not a date')")).toThrow(/invalid date/);
  });
});

describe('format', () => {
  it('writes values back in shell syntax that parses again', () => {
    const value = { _id: new ObjectId('64b7f0a2c2a4f1a2b3c4d5e6'), 'a-b': [1, 'x\'y'], at: new Date('2024-01-02T03:04:05Z'), n: Long.fromString('12'), u: new UUID('3b241101-e2bb-4255-8caf-4136c566a962') };
    const text = shellText(value);
    expect(text).toBe(
      "{ _id: ObjectId('64b7f0a2c2a4f1a2b3c4d5e6'), 'a-b': [1, 'x\\'y'], at: ISODate('2024-01-02T03:04:05.000Z'), n: Long('12'), u: UUID('3b241101-e2bb-4255-8caf-4136c566a962') }",
    );
    expect(shellText(parseValue(text))).toBe(text);
  });

  it('shows scalars as they are and the rest as shell text in cells', () => {
    expect(cellValue('x')).toBe('x');
    expect(cellValue(new Int32(4))).toBe(4);
    expect(cellValue(Long.fromString('9007199254740993'))).toBe('9007199254740993');
    expect(cellValue(Long.fromNumber(7))).toBe(7);
    expect(cellValue(new Date('2024-01-02T03:04:05Z'))).toBe('2024-01-02T03:04:05.000Z');
    expect(cellValue({ a: 1 })).toBe('{ a: 1 }');
    expect(cellValue(undefined)).toBeNull();
  });

  it('makes one column per field, _id first, in order of appearance', () => {
    const t = documentTable([{ name: 'a', _id: 1 }, { _id: 2, age: 3, tags: ['x'] }]);
    expect(t.columns).toEqual(['_id', 'name', 'age', 'tags']);
    expect(t.rows).toEqual([
      [1, 'a', null, null],
      [2, null, 3, "['x']"],
    ]);
    expect(documentTable(['a', 'b'])).toEqual({ columns: ['value'], rows: [['a'], ['b']] });
    expect(documentTable([5])).toEqual({ columns: ['value'], rows: [[5]] });
  });
});

describe('running helpers', () => {
  const src = 'db.a.find()\ndb.b.find({\n  x: 1\n})\n\ndb.c.find()';
  it('picks the statement at the cursor, the selected ones, or the whole file', () => {
    expect(chunksToRun(src, 'file').map((c) => c.text)).toHaveLength(3);
    expect(chunksToRun(src, { from: src.indexOf('x: 1'), to: src.indexOf('x: 1') }).map((c) => c.text)).toEqual(['db.b.find({\n  x: 1\n})']);
    expect(chunksToRun(src, { from: src.indexOf('})') + 3, to: src.indexOf('})') + 3 })).toHaveLength(1);
    expect(chunksToRun(src, { from: 0, to: src.indexOf('db.b') + 2 }).map((c) => c.text)).toEqual(['db.a.find()', 'db.b.find({\n  x: 1\n})']);
  });

  it('flags statements that drop or empty collections', () => {
    expect(dangerousStatement(parseStatement('db.dropDatabase()'))).toBe('db.dropDatabase()');
    expect(dangerousStatement(parseStatement('db.a.drop()'))).toBe('db.a.drop()');
    expect(dangerousStatement(parseStatement('db.a.deleteMany({})'))).toBe('db.a.deleteMany({})');
    expect(dangerousStatement(parseStatement('db.a.deleteMany({ x: 1 })'))).toBeUndefined();
    expect(dangerousStatement(parseStatement('db.a.find()'))).toBeUndefined();
  });

  it('quotes collection names that are not identifiers', () => {
    expect(collectionExpression('orders')).toBe('db.orders');
    expect(collectionExpression('my-orders')).toBe("db.getCollection('my-orders')");
    expect(collectionExpression('stats')).toBe("db.getCollection('stats')");
    expect(parseStatement(`${collectionExpression("o'k")}.find()`)).toMatchObject({ collection: "o'k" });
  });
});

describe('connection strings', () => {
  it('lists hosts and re-points a string at a tunnel', () => {
    expect(mongoUriHosts('mongodb://u:p@a.example:27018,b.example/app?replicaSet=rs0')).toEqual({
      srv: false,
      hosts: [
        { host: 'a.example', port: 27018 },
        { host: 'b.example', port: 27017 },
      ],
    });
    expect(mongoUriHosts('mongodb+srv://u:p@cluster0.example.net/').srv).toBe(true);
    expect(withMongoAddress('mongodb://u:p@a.example:27018,b.example/app?tls=true', '127.0.0.1', 4000)).toBe('mongodb://u:p@127.0.0.1:4000/app?tls=true');
    expect(() => mongoUriHosts('http://x')).toThrow(/mongodb:\/\//);
  });
});

describe('completion context', () => {
  it('knows what the cursor is after', () => {
    expect(mongoCompletionContext('db.')).toEqual({ kind: 'dbMember', typed: '' });
    expect(mongoCompletionContext('  db.ord')).toEqual({ kind: 'dbMember', typed: 'ord' });
    expect(mongoCompletionContext('db.orders.fi')).toEqual({ kind: 'collectionMethod', typed: 'fi' });
    expect(mongoCompletionContext("db.getCollection('a-b').")).toEqual({ kind: 'collectionMethod', typed: '' });
    expect(mongoCompletionContext('db.orders.find({}).so')).toEqual({ kind: 'cursorMethod', typed: 'so' });
    expect(mongoCompletionContext('db.orders.find({ total: { $g')).toEqual({ kind: 'operator', typed: 'g' });
    expect(mongoCompletionContext('use sh')).toEqual({ kind: 'database', typed: 'sh' });
    expect(mongoCompletionContext('')).toEqual({ kind: 'top' });
    expect(mongoCompletionContext('db.orders.find({ _id: Obj')).toEqual({ kind: 'value', typed: 'Obj' });
  });
});
