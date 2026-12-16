import * as vscode from 'vscode';
import { CatalogCache } from '../connections/catalog';
import { ConnectionManager } from '../connections/manager';
import { ParamValue, StatementResult, TableInfo } from '../drivers/types';
import { editMapping, resultColumnMapping } from '../sql/editable';
import { GridChange, gridStatements, rowsSql, RowSqlKind } from '../sql/generate';
import { singleTableSelect, tableReferences } from '../sql/parse';
import { toCell } from '../webviews/cells';
import { ResultsSink, ResultsView } from '../webviews/resultsView';
import { Binding, DocumentBindings } from './bindings';
import { showSqlDocument } from './sqlDocument';
import { t } from '../l10n';

export interface GridEdit {
  id: number;
  /** Table column behind each result column; null = read-only. */
  columns: (string | null)[];
  key: number[];
  table: string;
}

interface EditContext {
  connectionId: string;
  database?: string;
  dialect: string;
  info: TableInfo;
  sql: string;
  /** Table column behind each result column. */
  columns: (string | null)[];
  table: string;
}

/** A change as the grid sends it: values by result column index. */
export interface GridRowChange {
  kind: GridChange['kind'];
  key?: Record<number, ParamValue>;
  values?: Record<number, ParamValue>;
}

/** A result whose rows can become SQL even though it does not map onto one table. */
interface LooseContext {
  connectionId: string;
  database?: string;
  dialect: string;
  /** Result column names and types. */
  names: string[];
  types: (string | undefined)[];
  /** The first table the query reads, offered as the target. */
  guess?: string;
}

const MAX_CONTEXTS = 200;
const KIND_LABELS: Record<RowSqlKind, string> = { insert: 'INSERT', update: 'UPDATE', delete: 'DELETE' };

/**
 * Makes single-table results editable (NetBeans-style): decides which result columns map to
 * table columns, and turns the grid's pending changes into parameterized DML committed in one
 * transaction on a connection of its own; then re-runs the query to show the saved rows.
 * Any single-table result (editable or not) can also turn one of its rows into SQL.
 */
export class GridEditor {
  private readonly contexts = new Map<number, EditContext>();
  private readonly loose = new Map<number, LooseContext>();
  private nextId = 1;

  constructor(
    private readonly manager: ConnectionManager,
    private readonly catalog: CatalogCache,
    results: ResultsView,
    private readonly bindings: DocumentBindings,
  ) {
    results.onCommit((sink, editId, changes) => this.commit(sink, editId, changes));
    results.onRowSql((source, kind, rows) => this.rowSql(source, kind, rows));
  }

  /**
   * Edit info for a result, or a reason it stays read-only, plus `source` (for row SQL): every
   * result gets one; when its columns do not map onto one table, the SQL asks for the table.
   */
  async prepare(binding: Binding, dialect: string, sql: string, result: StatementResult): Promise<{ edit?: GridEdit; readOnly?: string; source?: number }> {
    if (!result.columns.length) {
      return {};
    }
    const select = singleTableSelect(sql);
    try {
      const table = select && (await this.catalog.resolve(binding.connectionId, binding.database, select.table.schema, select.table.name, select.table.quoted));
      const info = select && table && (await this.catalog.describe(binding.connectionId, { database: binding.database, schema: table.schema, name: table.name }));
      if (select && info) {
        const names = result.columns.map((c) => c.name);
        const mapping = editMapping(select, names, info);
        const columns = 'reason' in mapping ? resultColumnMapping(select, names, info) : mapping.columns;
        if (columns?.some(Boolean)) {
          const id = this.register();
          const tableName = [info.ref.schema, info.ref.name].filter(Boolean).join('.');
          this.contexts.set(id, { connectionId: binding.connectionId, database: binding.database, dialect, info, sql, columns, table: tableName });
          return 'reason' in mapping ? { readOnly: mapping.reason, source: id } : { edit: { id, ...mapping, table: tableName }, source: id };
        }
        if ('reason' in mapping) {
          return { readOnly: mapping.reason, ...this.looseSource(binding, dialect, sql, result) };
        }
      }
    } catch {
      // Falls back to SQL that asks for the table.
    }
    return this.looseSource(binding, dialect, sql, result);
  }

  private looseSource(binding: Binding, dialect: string, sql: string, result: StatementResult): { source: number } {
    const id = this.register();
    const first = tableReferences(sql)[0];
    this.loose.set(id, {
      connectionId: binding.connectionId,
      database: binding.database,
      dialect,
      names: result.columns.map((c) => c.name),
      types: result.columns.map((c) => c.type),
      guess: first && [first.schema, first.name].filter(Boolean).join('.'),
    });
    return { source: id };
  }

  /** A new context id; the oldest contexts are forgotten past MAX_CONTEXTS. */
  private register(): number {
    const id = this.nextId++;
    for (const map of [this.contexts, this.loose] as Map<number, unknown>[]) {
      const stale = [...map.keys()].filter((k) => k <= id - MAX_CONTEXTS);
      stale.forEach((k) => map.delete(k));
    }
    return id;
  }

  /**
   * Opens one INSERT, UPDATE or DELETE per result row (values by result column) in a new editor
   * bound to the result's connection; without `kind` it asks which.
   */
  private async rowSql(source: number, kind: RowSqlKind | undefined, rows: ParamValue[][]): Promise<void> {
    const context = this.contexts.get(source);
    const loose = this.loose.get(source);
    if ((!context && !loose) || !rows.length) {
      if (!rows.length) {
        return;
      }
      vscode.window.showWarningMessage(t('Run the query again to generate SQL from its rows.'));
      return;
    }
    if (!kind) {
      const count = rows.length === 1 ? t('1 row') : t('{0} rows', rows.length);
      const picked = await vscode.window.showQuickPick(
        (['insert', 'update', 'delete'] as RowSqlKind[]).map((k) => ({ label: KIND_LABELS[k], description: count, statement: k })),
        { placeHolder: t('Generate SQL for {0}', count) },
      );
      if (!picked) {
        return;
      }
      kind = picked.statement;
    }
    const target = context ? { ...context, key: undefined, dropped: [] as string[] } : await this.looseTarget(loose!, kind);
    if (!target) {
      return;
    }
    const values = rows.map((row) => {
      const byName: Record<string, ParamValue> = {};
      target.columns.forEach((column, i) => {
        if (column) {
          byName[column] = row[i] ?? null;
        }
      });
      return byName;
    });
    const note = target.dropped.length ? `-- ${t('Not columns of {0}: {1}', target.info.ref.name, target.dropped.join(', '))}\n` : '';
    const sql = note + rowsSql(kind, target.info, target.dialect, values, target.key);
    const doc = await vscode.workspace.openTextDocument({ language: 'sql', content: `${sql}\n` });
    await this.bindings.set(doc, { connectionId: target.connectionId, database: target.database });
    await showSqlDocument(doc);
  }

  /**
   * Table, column mapping and key for rows of a result that spans several tables or has
   * computed columns: asks for the table (the first one the query reads is offered); columns
   * missing from a known table are dropped, and UPDATE/DELETE ask for the key when the result
   * lacks the primary key.
   */
  private async looseTarget(context: LooseContext, kind: RowSqlKind) {
    const typed = await vscode.window.showInputBox({
      title: t('Generate {0}', KIND_LABELS[kind]),
      prompt: t('Table the statements are for (schema.table)'),
      value: context.guess ?? '',
      validateInput: (v) => (v.trim() ? undefined : t('Enter a table name')),
    });
    if (!typed?.trim()) {
      return undefined;
    }
    const ref = tableReferences(`SELECT * FROM ${typed.trim()}`)[0] ?? { name: typed.trim(), quoted: false };
    let info: TableInfo | undefined;
    try {
      const found = await this.catalog.resolve(context.connectionId, context.database, ref.schema, ref.name, ref.quoted);
      info = found && (await this.catalog.describe(context.connectionId, { database: context.database, schema: found.schema, name: found.name }));
    } catch {
      info = undefined;
    }
    // A table the catalog does not know: the result columns, as they are.
    info ??= {
      ref: { schema: ref.schema, name: ref.name },
      kind: 'table',
      columns: context.names.map((name, i) => ({ name, type: context.types[i] ?? '', nullable: true, primaryKey: false })),
      primaryKey: [],
      indexes: [],
    };
    const known = new Map(info.columns.map((c) => [c.name.toLowerCase(), c.name]));
    const seen = new Set<string>();
    const columns = context.names.map((name) => {
      const column = known.get(name.toLowerCase());
      if (!column || seen.has(column)) {
        return null;
      }
      seen.add(column);
      return column;
    });
    const dropped = context.names.filter((_, i) => !columns[i]);
    if (!columns.some(Boolean)) {
      vscode.window.showWarningMessage(t('No column of the result belongs to {0}.', typed.trim()));
      return undefined;
    }
    let key: string[] | undefined;
    const present = columns.filter((c): c is string => Boolean(c));
    if (kind !== 'insert' && !(info.primaryKey.length && info.primaryKey.every((k) => present.includes(k)))) {
      const guess = new Set(present.filter((c) => /^_?id$/i.test(c)));
      const picked = await vscode.window.showQuickPick(
        present.map((c) => ({ label: c, picked: guess.has(c) })),
        { canPickMany: true, title: t('Generate {0}', KIND_LABELS[kind]), placeHolder: t('Columns that identify each row (none: every column)') },
      );
      if (!picked) {
        return undefined;
      }
      key = picked.map((p) => p.label);
    }
    return { connectionId: context.connectionId, database: context.database, dialect: context.dialect, info, columns, key, dropped };
  }

  private async commit(sink: ResultsSink, editId: number, changes: GridRowChange[]): Promise<void> {
    const context = this.contexts.get(editId);
    if (!context) {
      sink.post({ type: 'committed', editId, ok: false, message: t('These rows can no longer be saved; run the query again.') });
      return;
    }
    const { info, dialect, connectionId, database, columns, table } = context;
    // Result column index → table column name; read-only columns are dropped.
    const byName = (values?: Record<number, ParamValue>): Record<string, ParamValue> | undefined =>
      values &&
      Object.fromEntries(
        Object.entries(values)
          .filter(([i]) => columns[Number(i)])
          .map(([i, v]) => [columns[Number(i)]!, v]),
      );
    const config = this.manager.config(connectionId);
    const started = Date.now();
    try {
      const statements = gridStatements(
        info,
        dialect,
        changes.map((c) => ({ kind: c.kind, key: byName(c.key), values: byName(c.values) })),
      );
      const driver = await this.manager.connectSql(connectionId);
      await driver.transaction(database, statements);
      const counts = { insert: 0, update: 0, delete: 0 };
      changes.forEach((c) => counts[c.kind]++);
      sink.post({
        type: 'log',
        entry: {
          time: new Date().toLocaleTimeString(),
          connection: config.name,
          sql: statements.map((s) => s.sql).join(';\n').slice(0, 200),
          ok: true,
          message: t('Saved to {0}: {1} updated, {2} inserted, {3} deleted', table, counts.update, counts.insert, counts.delete),
          durationMs: Date.now() - started,
        },
      });
      // Show the rows as saved (generated keys, defaults, triggers).
      let refreshed: StatementResult | undefined;
      try {
        const maxRows = vscode.workspace.getConfiguration('dbclient').get<number>('maxRows', 5000);
        [refreshed] = await driver.execute(context.sql, { database, maxRows });
      } catch {
        refreshed = undefined;
      }
      sink.post({
        type: 'committed',
        editId,
        ok: true,
        rows: refreshed?.rows.map((r) => r.map(toCell)),
        rowCount: refreshed?.rowCount ?? undefined,
        truncated: refreshed?.truncated,
      });
    } catch (err) {
      const message = (err as Error).message;
      sink.post({ type: 'committed', editId, ok: false, message });
      sink.post({
        type: 'log',
        entry: { time: new Date().toLocaleTimeString(), connection: config.name, sql: `-- ${table}`, ok: false, message: t('Nothing was saved: {0}', message) },
      });
      vscode.window.showErrorMessage(t('Could not save the changes: {0}', message));
    }
  }
}
