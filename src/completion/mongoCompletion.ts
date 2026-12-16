import * as vscode from 'vscode';
import { ConnectionManager } from '../connections/manager';
import { COLLECTION_METHODS, CURSOR_METHODS, DB_METHODS } from '../mongo/methods';
import { isDocumentDriver } from '../drivers/types';
import { CONSTRUCTORS, MONGO_OPERATORS, mongoCompletionContext, TOP } from '../mongo/completion';
import { DocumentBindings } from '../editor/bindings';

/** db., collection names and methods, cursor methods, `$` operators and shell constructors in .mongodb editors. */
export class MongoCompletionProvider implements vscode.CompletionItemProvider {
  constructor(
    private readonly manager: ConnectionManager,
    private readonly bindings: DocumentBindings,
  ) {}

  async provideCompletionItems(doc: vscode.TextDocument, position: vscode.Position): Promise<vscode.CompletionItem[]> {
    const before = doc.lineAt(position.line).text.slice(0, position.character);
    if (/^\s*\/\//.test(before)) {
      return [];
    }
    const context = mongoCompletionContext(before);
    if (!context) {
      return [];
    }
    const item = (label: string, kind: vscode.CompletionItemKind, detail?: string, snippet?: string) => {
      const ci = new vscode.CompletionItem(label, kind);
      ci.detail = detail;
      if (snippet) {
        ci.insertText = new vscode.SnippetString(snippet);
      }
      return ci;
    };
    switch (context.kind) {
      case 'top':
        return TOP.map((w) => item(w, vscode.CompletionItemKind.Keyword));
      case 'database':
        return (await this.databases(doc)).map((d) => item(d, vscode.CompletionItemKind.Module, 'database'));
      case 'dbMember': {
        const collections = (await this.collections(doc)).map((c) => {
          const ci = item(c, vscode.CompletionItemKind.Struct, 'collection');
          if (!/^[A-Za-z_$][\w$]*$/.test(c) || DB_METHODS.includes(c)) {
            // Names that are not identifiers go through getCollection().
            ci.insertText = `getCollection('${c.replace(/'/g, "\\'")}')`;
            ci.filterText = c;
            ci.range = new vscode.Range(position.translate(0, -context.typed.length), position);
          }
          ci.sortText = `0${c}`;
          return ci;
        });
        const methods = [...DB_METHODS, 'getCollection', 'getSiblingDB'].map((m) => {
          const ci = item(m, vscode.CompletionItemKind.Method, 'db', `${m}($1)`);
          ci.sortText = `1${m}`;
          return ci;
        });
        return [...collections, ...methods];
      }
      case 'collectionMethod':
        return COLLECTION_METHODS.map((m) => item(m, vscode.CompletionItemKind.Method, 'collection', `${m}(${m === 'find' || m.startsWith('count') || m.startsWith('delete') ? '{$1}' : '$1'})`));
      case 'cursorMethod':
        return CURSOR_METHODS.map((m) => item(m, vscode.CompletionItemKind.Method, 'cursor', `${m}($1)`));
      case 'operator':
        return MONGO_OPERATORS.map((o) => {
          const ci = item(`$${o}`, vscode.CompletionItemKind.Operator);
          ci.insertText = o;
          ci.filterText = o;
          return ci;
        });
      case 'value':
        return CONSTRUCTORS.map((c) => item(c, vscode.CompletionItemKind.Constructor, 'BSON', `${c}('$1')`));
    }
  }

  private async liveDriver(doc: vscode.TextDocument) {
    const binding = this.bindings.get(doc);
    // Completion never opens a connection: only what is already connected is queried.
    const driver = binding && this.manager.driver(binding.connectionId);
    return driver && isDocumentDriver(driver) ? { driver, database: binding.database ?? driver.defaultDatabase } : undefined;
  }

  private async collections(doc: vscode.TextDocument): Promise<string[]> {
    const live = await this.liveDriver(doc);
    return live ? live.driver.collectionNames(live.database).catch(() => []) : [];
  }

  private async databases(doc: vscode.TextDocument): Promise<string[]> {
    const live = await this.liveDriver(doc);
    if (!live) {
      return [];
    }
    const nodes = await live.driver.children().catch(() => []);
    return nodes.filter((n) => n.kind === 'database' && n.database).map((n) => n.database!);
  }
}
