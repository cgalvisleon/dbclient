import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ObjectId } from 'mongodb';
import { MongoDriver } from '../../src/drivers/mongodb';
import { MONGO_BY_URI } from '../../src/drivers/mongoUri';
import { parseStatement, splitShell } from '../../src/mongo/shell';
import { documentTable } from '../../src/mongo/format';

// Runs against DBCLIENT_MONGO_HOST/_PORT/_USER/_PASSWORD (scripts/mongo-fixture.sh). Works in a
// database of its own (dbclient_it_<random>) and drops only that database.
const env = process.env;
const DB = `dbclient_it_${Date.now().toString(36)}`;

describe.skipIf(!env.DBCLIENT_MONGO_HOST)('MongoDriver (integration)', () => {
  const driver = new MongoDriver(
    {
      id: 'it',
      name: 'it',
      type: 'mongodb',
      options: { host: env.DBCLIENT_MONGO_HOST, port: Number(env.DBCLIENT_MONGO_PORT || 27017), username: env.DBCLIENT_MONGO_USER, authSource: 'admin', database: DB },
    },
    { password: env.DBCLIENT_MONGO_PASSWORD },
  );
  /** Runs a file of statements like the editor does and returns the last result. */
  const run = async (src: string, maxRows = 1000) => {
    let last;
    for (const chunk of splitShell(src)) {
      last = await driver.run(parseStatement(chunk.text, chunk.start), DB, maxRows);
    }
    return last!;
  };

  beforeAll(async () => {
    await driver.connect();
  });

  afterAll(async () => {
    await driver.run(parseStatement('db.dropDatabase()'), DB, 1).catch(() => undefined);
    await driver.disconnect();
  });

  it('inserts, finds with filters, sorts, limits and projects', async () => {
    const inserted = await run(`
      db.orders.insertMany([
        { _id: 1, customer: 'ana', total: 10.5, status: 'open', at: ISODate('2024-01-01T00:00:00Z') },
        { _id: 2, customer: 'bo', total: 99, status: 'paid', tags: ['vip'] },
        { _id: 3, customer: 'cy', total: 42, status: 'open', ref: ObjectId('64b7f0a2c2a4f1a2b3c4d5e6') },
      ])`);
    expect(inserted.value).toMatchObject({ acknowledged: true, insertedCount: 3 });

    const open = await run("db.orders.find({ status: 'open' }, { customer: 1, total: 1 }).sort({ total: -1 })");
    expect(open.documents).toEqual([
      { _id: 3, customer: 'cy', total: 42 },
      { _id: 1, customer: 'ana', total: 10.5 },
    ]);
    const firstTwo = await run('db.orders.find({ total: { $gte: 10 } }).sort({ _id: 1 }).skip(1).limit(2)');
    expect(firstTwo.documents?.map((d) => (d as { _id: number })._id)).toEqual([2, 3]);
    const byRef = await run("db.orders.findOne({ ref: ObjectId('64b7f0a2c2a4f1a2b3c4d5e6') })");
    expect(byRef.documents).toHaveLength(1);
    expect(((byRef.documents![0] as { ref: ObjectId }).ref).toHexString()).toBe('64b7f0a2c2a4f1a2b3c4d5e6');
    const regex = await run('db.orders.find({ customer: /^A/i })');
    expect(regex.documents).toHaveLength(1);

    const table = documentTable((await run('db.orders.find().sort({ _id: 1 })')).documents!);
    expect(table.columns).toEqual(['_id', 'customer', 'total', 'status', 'at', 'tags', 'ref']);
    expect(table.rows[0][4]).toBe('2024-01-01T00:00:00.000Z');
    expect(table.rows[1][5]).toBe("['vip']");
  });

  it('cuts results at maxRows and says so', async () => {
    const result = await run('db.orders.find()', 2);
    expect(result.documents).toHaveLength(2);
    expect(result.truncated).toBe(true);
    expect((await run('db.orders.find()', 3)).truncated).toBe(false);
  });

  it('counts, distincts and aggregates', async () => {
    expect((await run("db.orders.countDocuments({ status: 'open' })")).value).toBe(2);
    expect((await run("db.orders.find({ status: 'open' }).count()")).value).toBe(2);
    expect((await run('db.orders.estimatedDocumentCount()')).value).toBe(3);
    expect((await run("db.orders.distinct('status')")).documents?.sort()).toEqual(['open', 'paid']);
    const groups = await run("db.orders.aggregate([{ $group: { _id: '$status', n: { $sum: 1 }, total: { $sum: '$total' } } }, { $sort: { _id: 1 } }])");
    expect(groups.documents).toEqual([
      { _id: 'open', n: 2, total: 52.5 },
      { _id: 'paid', n: 1, total: 99 },
    ]);
  });

  it('updates, replaces and deletes', async () => {
    expect((await run("db.orders.updateOne({ _id: 1 }, { $set: { status: 'paid' }, $inc: { total: 1 } })")).value).toMatchObject({ matchedCount: 1, modifiedCount: 1 });
    expect((await run("db.orders.updateMany({ status: 'paid' }, [{ $set: { flagged: true } }])")).value).toMatchObject({ matchedCount: 2 });
    expect((await run("db.orders.replaceOne({ _id: 3 }, { customer: 'cy', total: 1 })")).value).toMatchObject({ modifiedCount: 1 });
    const updated = await run("db.orders.findOneAndUpdate({ _id: 2 }, { $set: { note: 'x' } }, { returnDocument: 'after' })");
    expect(updated.documents?.[0]).toMatchObject({ _id: 2, note: 'x' });
    expect((await run('db.orders.deleteOne({ _id: 3 })')).value).toMatchObject({ deletedCount: 1 });
    expect((await run('db.orders.find({}, { total: 1 }).sort({ _id: 1 })')).documents).toEqual([
      { _id: 1, total: 11.5 },
      { _id: 2, total: 99 },
    ]);
  });

  it('manages indexes, collections and views, and lists them in the tree', async () => {
    expect((await run("db.orders.createIndex({ customer: 1 }, { unique: true, name: 'by_customer' })")).value).toBe('by_customer');
    expect((await run('db.orders.getIndexes()')).documents?.map((i) => (i as { name: string }).name)).toEqual(['_id_', 'by_customer']);
    await run("db.createCollection('my-logs')");
    await run("db.createView('open_orders', 'orders', [{ $match: { status: 'open' } }])");
    await run("db.getCollection('my-logs').insertOne({ m: 'hi' })");

    expect((await run('db.getCollectionNames()')).documents).toEqual(['my-logs', 'open_orders', 'orders', 'system.views']);
    expect(await driver.collectionNames(DB)).toEqual(['my-logs', 'open_orders', 'orders']);

    const databases = await driver.children();
    const db = databases.find((n) => n.label === DB)!;
    expect(db).toMatchObject({ kind: 'database', database: DB });
    expect(databases.some((n) => n.label === 'admin')).toBe(false);
    const collections = await driver.children(db);
    expect(collections.map((n) => [n.kind, n.label, n.description])).toEqual([
      ['table', 'my-logs', '1 docs'],
      ['view', 'open_orders', 'view on orders'],
      ['table', 'orders', '2 docs'],
    ]);
    const indexes = await driver.children(collections[2]);
    expect(indexes.map((n) => [n.label, n.description])).toEqual([
      ['_id_', '{ _id: 1 }'],
      ['by_customer', 'unique · { customer: 1 }'],
    ]);

    expect((await run("db.orders.dropIndex('by_customer')")).value).toMatchObject({ ok: 1 });
    expect((await run("db.getCollection('my-logs').drop()")).value).toBe(true);
  });

  it('runs commands, show and getSiblingDB', async () => {
    expect((await run('db.runCommand({ ping: 1 })')).value).toMatchObject({ ok: 1 });
    expect((await run("db.runCommand('buildInfo')")).value).toHaveProperty('version');
    expect((await run('show dbs')).documents?.some((d) => (d as { name: string }).name === DB)).toBe(true);
    expect((await run('show collections')).documents?.map((d) => (d as { name: string }).name)).toContain('orders');
    expect((await run(`db.getSiblingDB('${DB}').orders.countDocuments()`)).value).toBe(2);
    expect((await run('db.stats()')).value).toMatchObject({ db: DB });
  });

  it('reports server and usage errors', async () => {
    await expect(run("db.orders.insertOne({ _id: 1, customer: 'dup' })")).rejects.toThrow(/duplicate key/);
    await expect(run('db.orders.mapReduce()')).rejects.toThrow(/not supported/);
    await expect(run('db.orders.find().forEach()')).rejects.toThrow(/not supported after find/);
    await expect(run("db.orders.find('x')")).rejects.toThrow(/must be a document/);
  });

  it('connects with a connection string kept as a secret', async () => {
    const uriDriver = new MongoDriver(
      { id: 'uri', name: 'uri', type: 'mongodb', options: { connectBy: MONGO_BY_URI } },
      { uri: `mongodb://${env.DBCLIENT_MONGO_USER}:${env.DBCLIENT_MONGO_PASSWORD}@${env.DBCLIENT_MONGO_HOST}:${env.DBCLIENT_MONGO_PORT || 27017}/${DB}?authSource=admin` },
    );
    try {
      await uriDriver.connect();
      expect(uriDriver.defaultDatabase).toBe(DB);
      expect((await uriDriver.run(parseStatement('db.orders.countDocuments()'), undefined, 10)).value).toBe(2);
    } finally {
      await uriDriver.disconnect();
    }
  });

  it('rejects a wrong password', async () => {
    const bad = new MongoDriver(
      { id: 'bad', name: 'bad', type: 'mongodb', options: { host: env.DBCLIENT_MONGO_HOST, port: Number(env.DBCLIENT_MONGO_PORT || 27017), username: env.DBCLIENT_MONGO_USER } },
      { password: 'wrong' },
    );
    await expect(bad.connect()).rejects.toThrow(/Authentication failed/i);
    await bad.disconnect();
  });
});
