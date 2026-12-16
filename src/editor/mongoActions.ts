import * as vscode from 'vscode';
import { ConnectionManager } from '../connections/manager';
import { NodeItem } from '../tree/connectionsTree';
import { DocumentBindings } from './bindings';
import { MongoRunner } from './mongoRunner';
import { collectionExpression } from '../mongo/shell';
import { t } from '../l10n';

/** Tree actions of MongoDB nodes: open a collection's documents, drop collections, views and databases. */
export class MongoActions {
  constructor(
    private readonly manager: ConnectionManager,
    private readonly bindings: DocumentBindings,
    private readonly runner: MongoRunner,
  ) {}

  /** A new .mongodb editor bound to the node's database. */
  private async open(item: NodeItem, content: string): Promise<vscode.TextEditor> {
    const doc = await vscode.workspace.openTextDocument({ language: 'mongodb', content });
    await this.bindings.set(doc, { connectionId: item.connectionId, database: item.node.meta?.database ?? item.node.database });
    return vscode.window.showTextDocument(doc);
  }

  /** Opens `db.<collection>.find({})` and runs it. */
  async openData(item: NodeItem): Promise<void> {
    const collection = item.node.meta?.collection;
    if (!collection) {
      return;
    }
    const editor = await this.open(item, `${collectionExpression(collection)}.find({})\n`);
    editor.selection = new vscode.Selection(0, 0, 0, 0);
    await this.runner.run(editor, 'auto');
  }

  /** Same as Open Data without running it, the caret inside the filter. */
  async openQuery(item: NodeItem): Promise<void> {
    const collection = item.node.meta?.collection;
    if (!collection) {
      return;
    }
    const text = `${collectionExpression(collection)}.find({})`;
    const editor = await this.open(item, `${text}\n`);
    const at = new vscode.Position(0, text.length - 2);
    editor.selection = new vscode.Selection(at, at);
  }

  async drop(item: NodeItem): Promise<void> {
    const { kind } = item.node;
    const database = item.node.meta?.database ?? item.node.database;
    const collection = item.node.meta?.collection;
    if (!database || (kind !== 'database' && !collection)) {
      return;
    }
    const isDb = kind === 'database';
    const question = isDb
      ? t('Drop the database {0}?', database)
      : kind === 'view'
        ? t('Drop the view {0}?', `${database}.${collection}`)
        : t('Drop the collection {0}?', `${database}.${collection}`);
    const statement = isDb ? 'db.dropDatabase()' : `${collectionExpression(collection!)}.drop()`;
    const drop = t('Drop');
    const answer = await vscode.window.showWarningMessage(question, { modal: true, detail: `${statement}\n\n${t('This cannot be undone.')}` }, drop);
    if (answer !== drop) {
      return;
    }
    if (isDb) {
      // A whole database: the name has to be typed, like a schema in SQL.
      const typed = await vscode.window.showInputBox({
        title: question,
        prompt: t('Type {0} to confirm.', database),
        validateInput: (value) => (value === database ? undefined : t('Type {0} to confirm.', database)),
      });
      if (typed !== database) {
        return;
      }
    }
    try {
      const driver = await this.manager.connectDocument(item.connectionId);
      await driver.run(
        isDb
          ? { kind: 'db', call: { method: 'dropDatabase', args: [] } }
          : { kind: 'collection', collection: collection!, call: { method: 'drop', args: [] }, chain: [] },
        database,
        1,
      );
      this.manager.contentChangedOf(item.connectionId);
      vscode.window.setStatusBarMessage(t('Dropped {0}.', isDb ? database : `${database}.${collection}`), 4000);
    } catch (err) {
      vscode.window.showErrorMessage((err as Error).message);
    }
  }
}
