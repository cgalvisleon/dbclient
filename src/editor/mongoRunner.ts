import * as vscode from 'vscode';
import { ConnectionManager } from '../connections/manager';
import { isDocumentDriver } from '../drivers/types';
import { documentTable, shellText } from '../mongo/format';
import { chunksToRun, dangerousStatement, parseStatement, ShellChunk, ShellStatement, ShellSyntaxError } from '../mongo/shell';
import { QueryHistory } from '../store/queryHistory';
import { ResultsView } from '../webviews/resultsView';
import { DocumentBindings } from './bindings';
import { t } from '../l10n';

/** Runs `.mongodb` editor statements (mongosh syntax) and shows documents in the results panel. */
export class MongoRunner implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('dbclient-mongodb');
  private readonly running = new Map<string, string>();
  /** Documents whose run the user cancelled: the error that follows is not a diagnostic. */
  private readonly cancelled = new Set<string>();
  private readonly runningChanged = new vscode.EventEmitter<vscode.Uri>();
  /** Fires when a document starts or stops running. */
  readonly onDidChangeRunning = this.runningChanged.event;

  private readonly closed: vscode.Disposable;

  constructor(
    private readonly manager: ConnectionManager,
    private readonly bindings: DocumentBindings,
    private readonly results: ResultsView,
    private readonly history: QueryHistory,
  ) {
    // Untitled URIs are reused by the next new editor: errors must not outlive their document.
    this.closed = vscode.workspace.onDidCloseTextDocument((doc) => this.diagnostics.delete(doc.uri));
  }

  isRunning(doc: vscode.TextDocument): boolean {
    return this.running.has(doc.uri.toString());
  }

  async cancel(doc: vscode.TextDocument): Promise<boolean> {
    const key = doc.uri.toString();
    const id = this.running.get(key);
    const driver = id ? this.manager.driver(id) : undefined;
    if (!driver || !isDocumentDriver(driver)) {
      return false;
    }
    this.cancelled.add(key);
    await driver.cancel();
    return true;
  }

  async run(editor: vscode.TextEditor, mode: 'auto' | 'file'): Promise<void> {
    const doc = editor.document;
    const binding = this.bindings.get(doc) ?? (await this.bindings.pick(doc));
    if (!binding) {
      return;
    }
    const selection = editor.selection;
    const chunks = chunksToRun(doc.getText(), mode === 'file' ? 'file' : { from: doc.offsetAt(selection.start), to: doc.offsetAt(selection.end) });
    if (!chunks.length) {
      vscode.window.showInformationMessage(t('There is no statement to run.'));
      return;
    }
    this.diagnostics.delete(doc.uri);
    const parsed: { chunk: ShellChunk; statement: ShellStatement }[] = [];
    for (const chunk of chunks) {
      try {
        parsed.push({ chunk, statement: parseStatement(chunk.text, chunk.start) });
      } catch (err) {
        const at = err instanceof ShellSyntaxError ? err.offset : chunk.start;
        const range = new vscode.Range(doc.positionAt(at), doc.positionAt(Math.max(at + 1, chunk.end)));
        this.diagnostics.set(doc.uri, [new vscode.Diagnostic(range, (err as Error).message, vscode.DiagnosticSeverity.Error)]);
        editor.revealRange(range);
        vscode.window.showErrorMessage(t('Syntax error: {0}', (err as Error).message));
        return;
      }
    }
    const dangerous = parsed.map((p) => dangerousStatement(p.statement)).filter((d): d is string => !!d);
    if (dangerous.length) {
      const run = t('Run');
      const answer = await vscode.window.showWarningMessage(t('This runs {0}. Continue?', dangerous.join(', ')), { modal: true }, run);
      if (answer !== run) {
        return;
      }
    }

    const config = this.manager.config(binding.connectionId);
    const settings = vscode.workspace.getConfiguration('dbclient');
    const pageSize = settings.get<number>('pageSize', 100);
    const maxRows = settings.get<number>('maxRows', 10000);
    await this.results.reveal();
    this.results.post({ type: 'run', title: config.name, pageSize });

    const key = doc.uri.toString();
    this.cancelled.delete(key);
    this.running.set(key, binding.connectionId);
    this.runningChanged.fire(doc.uri);
    let database = binding.database;
    let failed = false;
    try {
      const driver = await this.manager.connectDocument(binding.connectionId);
      for (const { chunk, statement } of parsed) {
        const pos = doc.positionAt(chunk.start);
        const location = { uri: key, line: pos.line, character: pos.character };
        const started = Date.now();
        const used = database ?? driver.defaultDatabase;
        try {
          const result = await driver.run(statement, database, maxRows);
          const durationMs = Date.now() - started;
          if (statement.kind === 'use') {
            // Like mongosh: `use` switches the editor's database for what runs next.
            database = statement.database;
            await this.bindings.set(doc, { connectionId: binding.connectionId, database });
          }
          const items = result.documents ?? (result.value === undefined ? [] : [result.value]);
          const table = documentTable(items);
          this.history.add({
            time: new Date(started).toISOString(),
            connectionId: binding.connectionId,
            database: used,
            language: 'mongodb',
            text: chunk.text,
            ok: true,
            durationMs,
            rows: result.documents?.length,
          });
          this.results.post({
            type: 'result',
            tab: {
              title: chunk.text.length > 40 ? `${chunk.text.slice(0, 39).replace(/\s+/g, ' ')}…` : chunk.text.replace(/\s+/g, ' '),
              sql: chunk.text,
              command: statementLabel(statement),
              columns: table.columns.map((name) => ({ name })),
              rows: table.rows,
              rowCount: table.rows.length,
              truncated: !!result.truncated,
              durationMs,
            },
          });
          const summary = result.documents
            ? t('{0} documents', result.documents.length) + (result.truncated ? ` (${t('limited to {0}', maxRows)})` : '')
            : shellText(result.value).slice(0, 160);
          this.log(config.name, chunk.text, true, summary, location, durationMs);
        } catch (err) {
          failed = true;
          this.history.add({
            time: new Date(started).toISOString(),
            connectionId: binding.connectionId,
            database: used,
            language: 'mongodb',
            text: chunk.text,
            ok: false,
            durationMs: Date.now() - started,
            error: (err as Error).message,
          });
          if (this.cancelled.has(key)) {
            this.log(config.name, chunk.text, false, t('Cancelled: {0}', (err as Error).message), location);
            break;
          }
          this.log(config.name, chunk.text, false, (err as Error).message, location);
          this.diagnostics.set(doc.uri, [
            new vscode.Diagnostic(new vscode.Range(pos, doc.positionAt(chunk.end)), (err as Error).message, vscode.DiagnosticSeverity.Error),
          ]);
          break;
        }
      }
    } catch (err) {
      failed = true;
      this.log(config.name, parsed[0].chunk.text, false, (err as Error).message);
    } finally {
      this.running.delete(key);
      this.cancelled.delete(key);
      this.runningChanged.fire(doc.uri);
    }
    if (failed) {
      this.results.post({ type: 'focusLog' });
    }
  }

  private log(connection: string, text: string, ok: boolean, message: string, location?: { uri: string; line: number; character: number }, durationMs?: number): void {
    this.results.post({
      type: 'log',
      entry: { time: new Date().toLocaleTimeString(), connection, sql: text, ok, message, durationMs, location },
    });
  }

  dispose(): void {
    this.closed.dispose();
    this.runningChanged.dispose();
    this.diagnostics.dispose();
  }
}

/** Short command tag for the result tab (`find`, `insertOne`, `show dbs`). */
function statementLabel(s: ShellStatement): string {
  switch (s.kind) {
    case 'use':
      return 'use';
    case 'show':
      return `show ${s.what}`;
    case 'db':
      return s.call.method;
    case 'collection':
      return s.call.method;
  }
}
