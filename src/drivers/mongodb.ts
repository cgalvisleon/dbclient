import { Db, Document, MongoClient, MongoClientOptions } from 'mongodb';
import { ConnectionConfig, ConnectionSecrets, DbNode, DocumentDriver, DocumentResult, DriverFactory } from './types';
import { MethodCall, ShellStatement } from '../mongo/shell';
import { CURSOR_METHODS, DB_METHODS, COLLECTION_METHODS } from '../mongo/methods';
import { shellText } from '../mongo/format';
import { sslFields, tlsOptions } from './tls';
import { sshFields } from './sshTunnel';
import { productionFields } from './production';
import { MONGO_BY_HOST, MONGO_BY_URI, mongoUriHosts, usesMongoUri, withMongoAddress } from './mongoUri';

const SYSTEM_DATABASES = new Set(['admin', 'config', 'local']);
/** Collections whose estimated count the tree asks for; bigger databases show none. */
const COUNT_LIMIT = 200;

const makePath = (...segments: string[]) => segments.map(encodeURIComponent).join('/');

const supported = (what: string, list: string[]) => `Supported: ${list.map((m) => `${what}${m}()`).join(', ')}`;

const doc = (v: unknown, what: string): Document => {
  if (v === undefined) {
    return {};
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    throw new Error(`${what} must be a document ({ … })`);
  }
  return v as Document;
};
const docs = (v: unknown, what: string): Document[] => {
  if (!Array.isArray(v)) {
    throw new Error(`${what} must be an array ([ … ])`);
  }
  return v as Document[];
};
const name = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) {
    throw new Error(`${what} must be a string`);
  }
  return v;
};
const num = (v: unknown, what: string): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new Error(`${what} must be a number`);
  }
  return n;
};

/** Write results and other driver objects as plain documents the grid can show. */
function plain(value: unknown): unknown {
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value as { _bsontype?: string })._bsontype && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v !== 'function') {
        out[k] = v;
      }
    }
    return out;
  }
  return value;
}

export class MongoDriver implements DocumentDriver {
  readonly type = 'mongodb';
  private client?: Promise<MongoClient>;

  constructor(
    private readonly config: ConnectionConfig,
    private readonly secrets: ConnectionSecrets,
  ) {}

  get defaultDatabase(): string {
    const configured = String(this.config.options.database ?? '').trim();
    if (configured) {
      return configured;
    }
    if (usesMongoUri(this.config.options)) {
      const m = /^mongodb(?:\+srv)?:\/\/[^/]*\/([^?]+)/i.exec(String(this.secrets.uri ?? '').trim());
      if (m) {
        return decodeURIComponent(m[1]);
      }
    }
    return 'test';
  }

  /** Connection string and client options built from the form. */
  clientArgs(): { uri: string; options: MongoClientOptions } {
    const o = this.config.options;
    const options: MongoClientOptions = { appName: 'dbclient', serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 };
    let uri: string;
    let host: string;
    if (usesMongoUri(o)) {
      uri = String(this.secrets.uri ?? '').trim();
      if (!uri) {
        throw new Error('The connection string is empty.');
      }
      const { hosts } = mongoUriHosts(uri);
      host = hosts[0]?.host ?? 'localhost';
      if (o.tunneled) {
        // SSH tunnel: same credentials and options, the tunnel's local address.
        uri = withMongoAddress(uri, String(o.host), Number(o.port));
      }
    } else {
      host = String(o.host || 'localhost');
      const port = Number(o.port || 27017);
      uri = `mongodb://${host.includes(':') ? `[${host}]` : host}:${port}/`;
    }
    if (o.username) {
      options.auth = { username: String(o.username), password: this.secrets.password || undefined };
    }
    if (o.authSource) {
      options.authSource = String(o.authSource);
    }
    if (o.directConnection) {
      options.directConnection = true;
    }
    const tls = tlsOptions(o, this.secrets, host);
    if (tls) {
      options.tls = true;
      Object.assign(options, Object.fromEntries(Object.entries(tls).filter(([, v]) => v !== undefined)));
      if (!tls.rejectUnauthorized) {
        options.tlsAllowInvalidHostnames = true;
      }
    }
    return { uri, options };
  }

  private connected(): Promise<MongoClient> {
    if (!this.client) {
      const { uri, options } = this.clientArgs();
      const client = new MongoClient(uri, options);
      this.client = client.connect();
      this.client.catch(() => (this.client = undefined));
    }
    return this.client;
  }

  async connect(): Promise<void> {
    const client = await this.connected();
    await client.db(this.defaultDatabase).command({ ping: 1 });
  }

  async disconnect(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await (await client?.catch(() => undefined))?.close();
  }

  /** Closes the client, which aborts every operation in flight; the next statement opens a new one. */
  async cancel(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await (await client?.catch(() => undefined))?.close(true);
  }

  private async db(database?: string): Promise<Db> {
    return (await this.connected()).db(database || this.defaultDatabase);
  }

  async collectionNames(database: string): Promise<string[]> {
    const list = await (await this.db(database)).listCollections({}, { nameOnly: true, authorizedCollections: true }).toArray();
    return list.map((c) => c.name).filter((n) => !n.startsWith('system.')).sort();
  }

  async children(parent?: DbNode): Promise<DbNode[]> {
    if (!parent) {
      return this.databases();
    }
    const database = parent.meta?.database ?? this.defaultDatabase;
    if (parent.kind === 'database') {
      return this.collections(database);
    }
    if (parent.kind === 'table') {
      const collection = parent.meta?.collection ?? parent.label;
      const indexes = await (await this.db(database)).collection(collection).indexes();
      return indexes.map((ix) => ({
        kind: 'index' as const,
        label: String(ix.name),
        path: makePath(database, 'c', collection, 'i', String(ix.name)),
        expandable: false,
        database,
        description: [ix.unique ? 'unique' : undefined, shellText(ix.key)].filter(Boolean).join(' · '),
        tooltip: shellText(ix),
        meta: { database, collection, index: String(ix.name) },
      }));
    }
    return [];
  }

  private async databases(): Promise<DbNode[]> {
    const client = await this.connected();
    let list: { name: string; sizeOnDisk?: number; empty?: boolean }[];
    try {
      list = (await client.db('admin').admin().listDatabases({ authorizedDatabases: true })).databases;
    } catch {
      // A user limited to one database may not list the others.
      list = [];
    }
    const showSystem = this.config.options.showSystemDatabases === true;
    const names = new Map(list.filter((d) => showSystem || !SYSTEM_DATABASES.has(d.name)).map((d) => [d.name, d]));
    if (!names.has(this.defaultDatabase)) {
      names.set(this.defaultDatabase, { name: this.defaultDatabase });
    }
    return [...names.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((d) => ({
        kind: 'database' as const,
        label: d.name,
        path: makePath(d.name),
        expandable: true,
        database: d.name,
        description: [d.sizeOnDisk !== undefined ? `${(d.sizeOnDisk / 1048576).toFixed(2)} MB` : undefined, d.name === this.defaultDatabase ? 'default' : undefined]
          .filter(Boolean)
          .join(' · '),
        meta: { database: d.name },
      }));
  }

  private async collections(database: string): Promise<DbNode[]> {
    const db = await this.db(database);
    const showSystem = this.config.options.showSystemDatabases === true;
    const list = (await db.listCollections({}, { authorizedCollections: true }).toArray())
      .filter((c) => showSystem || !c.name.startsWith('system.'))
      .sort((a, b) => a.name.localeCompare(b.name));
    const counted = list.filter((c) => c.type !== 'view').slice(0, COUNT_LIMIT);
    const counts = new Map(
      await Promise.all(
        counted.map(async (c) => [c.name, await db.collection(c.name).estimatedDocumentCount().catch(() => undefined)] as const),
      ),
    );
    return list.map((c) => {
      const view = c.type === 'view';
      const count = counts.get(c.name);
      return {
        kind: view ? ('view' as const) : ('table' as const),
        label: c.name,
        path: makePath(database, 'c', c.name),
        expandable: !view,
        database,
        description: view ? `view on ${String((c as { options?: { viewOn?: string } }).options?.viewOn ?? '')}` : count !== undefined ? `${count} docs` : c.type === 'timeseries' ? 'timeseries' : undefined,
        meta: { database, collection: c.name, schema: database, name: c.name },
      };
    });
  }

  async run(statement: ShellStatement, database: string | undefined, maxRows: number): Promise<DocumentResult> {
    const client = await this.connected();
    switch (statement.kind) {
      case 'use':
        return { value: `switched to db ${statement.database}` };
      case 'show':
        if (statement.what === 'dbs') {
          const { databases } = await client.db('admin').admin().listDatabases({ authorizedDatabases: true });
          return { documents: databases.map((d) => ({ name: d.name, sizeMb: Number(((d.sizeOnDisk ?? 0) / 1048576).toFixed(2)), empty: d.empty })) };
        }
        return {
          documents: (await (await this.db(database)).listCollections({}, { authorizedCollections: true }).toArray())
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => ({ name: c.name, type: c.type })),
        };
      case 'db':
        return this.runDb(await this.db(statement.database ?? database), statement.call, maxRows);
      case 'collection':
        return this.runCollection(await this.db(statement.database ?? database), statement.collection, statement.call, statement.chain, maxRows);
    }
  }

  private async runDb(db: Db, call: MethodCall, maxRows: number): Promise<DocumentResult> {
    const a = call.args;
    switch (call.method) {
      case 'getCollectionNames':
        return { documents: (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).sort() };
      case 'getCollectionInfos':
        return { documents: await db.listCollections(doc(a[0], 'The filter')).toArray() };
      case 'createCollection':
        await db.createCollection(name(a[0], 'The collection name'), doc(a[1], 'The options'));
        return { value: { ok: 1 } };
      case 'createView':
        await db.createCollection(name(a[0], 'The view name'), { viewOn: name(a[1], 'The source collection'), pipeline: docs(a[2] ?? [], 'The pipeline') });
        return { value: { ok: 1 } };
      case 'dropDatabase':
        return { value: { ok: (await db.dropDatabase()) ? 1 : 0, dropped: db.databaseName } };
      case 'stats':
        return { value: await db.command({ dbStats: 1, scale: a[0] === undefined ? 1 : num(a[0], 'The scale') }) };
      case 'runCommand':
        return { value: await db.command(typeof a[0] === 'string' ? { [a[0]]: 1 } : doc(a[0], 'The command')) };
      case 'adminCommand':
        return { value: await db.admin().command(typeof a[0] === 'string' ? { [a[0]]: 1 } : doc(a[0], 'The command')) };
      case 'serverStatus':
        return { value: await db.admin().serverStatus() };
      case 'version':
        return { value: (await db.admin().buildInfo()).version };
      case 'getName':
        return { value: db.databaseName };
      case 'aggregate':
        return this.read(db.aggregate(docs(a[0], 'The pipeline'), doc(a[1], 'The options')), maxRows);
    }
    throw new Error(`db.${call.method}() is not supported. ${supported('db.', DB_METHODS)}.`);
  }

  private async runCollection(db: Db, collectionName: string, call: MethodCall, chain: MethodCall[], maxRows: number): Promise<DocumentResult> {
    const c = db.collection(collectionName);
    const a = call.args;
    const cursorOnly = () => {
      if (chain.length) {
        throw new Error(`.${chain[0].method}() cannot follow .${call.method}()`);
      }
    };
    switch (call.method) {
      case 'find': {
        const filter = doc(a[0], 'The filter');
        const cursor = c.find(filter, doc(a[2], 'The options'));
        if (a[1] !== undefined) {
          cursor.project(doc(a[1], 'The projection'));
        }
        let limit: number | undefined;
        for (const step of chain) {
          const v = step.args[0];
          switch (step.method) {
            case 'sort': cursor.sort(doc(v, 'sort()')); break;
            case 'limit': limit = num(v, 'limit()'); break;
            case 'skip': cursor.skip(num(v, 'skip()')); break;
            case 'project':
            case 'projection': cursor.project(doc(v, `${step.method}()`)); break;
            case 'hint': cursor.hint(typeof v === 'string' ? v : doc(v, 'hint()')); break;
            case 'collation': cursor.collation(doc(v, 'collation()') as never); break;
            case 'maxTimeMS': cursor.maxTimeMS(num(v, 'maxTimeMS()')); break;
            case 'comment': cursor.comment(String(v)); break;
            case 'batchSize': cursor.batchSize(num(v, 'batchSize()')); break;
            case 'count': return { value: await c.countDocuments(filter) };
            case 'explain': return { value: await cursor.explain(typeof v === 'string' ? (v as 'queryPlanner') : 'queryPlanner') };
            case 'toArray':
            case 'pretty': break;
            default: throw new Error(`.${step.method}() is not supported after find(). ${supported('.', CURSOR_METHODS)}.`);
          }
        }
        if (limit) {
          cursor.limit(Math.abs(limit));
        }
        return this.read(cursor, maxRows);
      }
      case 'aggregate': {
        const cursor = c.aggregate(docs(a[0] ?? [], 'The pipeline'), doc(a[1], 'The options'));
        for (const step of chain) {
          if (step.method === 'explain') {
            return { value: await cursor.explain(typeof step.args[0] === 'string' ? (step.args[0] as 'queryPlanner') : 'queryPlanner') };
          }
          if (step.method !== 'toArray' && step.method !== 'pretty') {
            throw new Error(`.${step.method}() is not supported after aggregate()`);
          }
        }
        return this.read(cursor, maxRows);
      }
      case 'findOne': {
        cursorOnly();
        const found = await c.findOne(doc(a[0], 'The filter'), { projection: a[1] === undefined ? undefined : doc(a[1], 'The projection') });
        return { documents: found ? [found] : [] };
      }
      case 'countDocuments':
      case 'count':
        cursorOnly();
        return { value: await c.countDocuments(doc(a[0], 'The filter'), doc(a[1], 'The options')) };
      case 'estimatedDocumentCount':
        cursorOnly();
        return { value: await c.estimatedDocumentCount() };
      case 'distinct':
        cursorOnly();
        return { documents: await c.distinct(name(a[0], 'The field'), doc(a[1], 'The filter')) };
      case 'insertOne':
        cursorOnly();
        return { value: plain(await c.insertOne(doc(a[0], 'The document'), doc(a[1], 'The options'))) };
      case 'insertMany':
        cursorOnly();
        return { value: plain(await c.insertMany(docs(a[0], 'The documents'), doc(a[1], 'The options'))) };
      case 'insert':
        cursorOnly();
        return { value: plain(Array.isArray(a[0]) ? await c.insertMany(a[0] as Document[]) : await c.insertOne(doc(a[0], 'The document'))) };
      case 'updateOne':
      case 'updateMany': {
        cursorOnly();
        const update = Array.isArray(a[1]) ? (a[1] as Document[]) : doc(a[1], 'The update');
        const options = doc(a[2], 'The options');
        const filter = doc(a[0], 'The filter');
        return { value: plain(call.method === 'updateOne' ? await c.updateOne(filter, update, options) : await c.updateMany(filter, update, options)) };
      }
      case 'replaceOne':
        cursorOnly();
        return { value: plain(await c.replaceOne(doc(a[0], 'The filter'), doc(a[1], 'The replacement'), doc(a[2], 'The options'))) };
      case 'deleteOne':
        cursorOnly();
        return { value: plain(await c.deleteOne(doc(a[0], 'The filter'), doc(a[1], 'The options'))) };
      case 'deleteMany':
      case 'remove':
        cursorOnly();
        return { value: plain(await c.deleteMany(doc(a[0], 'The filter'), doc(a[1], 'The options'))) };
      case 'findOneAndUpdate': {
        cursorOnly();
        const update = Array.isArray(a[1]) ? (a[1] as Document[]) : doc(a[1], 'The update');
        const found = await c.findOneAndUpdate(doc(a[0], 'The filter'), update, doc(a[2], 'The options'));
        return { documents: found ? [found] : [] };
      }
      case 'findOneAndReplace': {
        cursorOnly();
        const found = await c.findOneAndReplace(doc(a[0], 'The filter'), doc(a[1], 'The replacement'), doc(a[2], 'The options'));
        return { documents: found ? [found] : [] };
      }
      case 'findOneAndDelete': {
        cursorOnly();
        const found = await c.findOneAndDelete(doc(a[0], 'The filter'), doc(a[1], 'The options'));
        return { documents: found ? [found] : [] };
      }
      case 'bulkWrite': {
        cursorOnly();
        const r = await c.bulkWrite(docs(a[0], 'The operations') as never, doc(a[1], 'The options'));
        return {
          value: {
            acknowledged: r.isOk(),
            insertedCount: r.insertedCount,
            matchedCount: r.matchedCount,
            modifiedCount: r.modifiedCount,
            deletedCount: r.deletedCount,
            upsertedCount: r.upsertedCount,
            insertedIds: r.insertedIds,
            upsertedIds: r.upsertedIds,
          },
        };
      }
      case 'createIndex':
        cursorOnly();
        return { value: await c.createIndex(doc(a[0], 'The index keys'), doc(a[1], 'The options')) };
      case 'createIndexes':
        cursorOnly();
        return { value: await c.createIndexes(docs(a[0], 'The index specs').map((key) => (key.key ? key : { key })) as never) };
      case 'dropIndex':
        cursorOnly();
        return { value: await c.dropIndex(typeof a[0] === 'string' ? a[0] : (doc(a[0], 'The index') as never)) };
      case 'dropIndexes':
        cursorOnly();
        return { value: await c.dropIndexes() };
      case 'getIndexes':
      case 'indexes':
        cursorOnly();
        return { documents: await c.indexes() };
      case 'drop':
        cursorOnly();
        return { value: await c.drop() };
      case 'renameCollection': {
        cursorOnly();
        await c.rename(name(a[0], 'The new name'), { dropTarget: a[1] === true });
        return { value: { ok: 1 } };
      }
      case 'stats':
        cursorOnly();
        return { value: await db.command({ collStats: collectionName, scale: a[0] === undefined ? 1 : num(a[0], 'The scale') }) };
    }
    throw new Error(`db.collection.${call.method}() is not supported. ${supported('.', COLLECTION_METHODS)}.`);
  }

  /** Reads a cursor up to `maxRows` documents, telling whether there were more. */
  private async read(cursor: { next(): Promise<Document | null>; close(): Promise<void> }, maxRows: number): Promise<DocumentResult> {
    const documents: Document[] = [];
    let truncated = false;
    try {
      for (;;) {
        const next = await cursor.next();
        if (next === null) {
          break;
        }
        if (documents.length >= maxRows) {
          truncated = true;
          break;
        }
        documents.push(next);
      }
    } finally {
      await cursor.close().catch(() => undefined);
    }
    return { documents, truncated };
  }
}

export const mongoFactory: DriverFactory = {
  type: 'mongodb',
  label: 'MongoDB',
  category: 'document',
  dialect: 'mongodb',
  fields: [
    { key: 'connectBy', label: 'Connect by', kind: 'select', default: MONGO_BY_HOST, choices: [MONGO_BY_HOST, MONGO_BY_URI] },
    { key: 'host', label: 'Host', kind: 'text', required: true, default: 'localhost', showWhen: { field: 'connectBy', values: [MONGO_BY_HOST] } },
    { key: 'port', label: 'Port', kind: 'number', required: true, default: 27017, showWhen: { field: 'connectBy', values: [MONGO_BY_HOST] } },
    {
      key: 'uri',
      label: 'Connection string',
      kind: 'password',
      secret: true,
      required: true,
      placeholder: 'mongodb+srv://user:password@cluster0.example.net/app',
      showWhen: { field: 'connectBy', values: [MONGO_BY_URI] },
      hint: 'Kept in the secret store, since it may carry the password. User and password below override the ones in it.',
    },
    { key: 'username', label: 'User', kind: 'text', placeholder: 'optional' },
    { key: 'password', label: 'Password', kind: 'password', secret: true },
    { key: 'authSource', label: 'Authentication database', kind: 'text', placeholder: 'admin' },
    { key: 'database', label: 'Default database', kind: 'text', placeholder: 'test', hint: 'Used by editors that name no database, and shown even when the user cannot list databases.' },
    {
      key: 'directConnection',
      label: 'Direct connection',
      kind: 'checkbox',
      default: false,
      showWhen: { field: 'connectBy', values: [MONGO_BY_HOST] },
      hint: 'Talk to this server only, without discovering the rest of its replica set (needed when the members\' addresses are not reachable from here).',
    },
    { key: 'showSystemDatabases', label: 'Show system databases and collections', kind: 'checkbox', default: false, hint: 'admin, config, local and system.* collections.' },
    ...sslFields(),
    ...sshFields(),
    ...productionFields(),
  ],
  create: (config, secrets) => new MongoDriver(config, secrets),
};
