// mongosh methods the driver runs; completion offers the same lists.

export const DB_METHODS = [
  'getCollectionNames', 'getCollectionInfos', 'createCollection', 'createView', 'dropDatabase', 'stats', 'runCommand',
  'adminCommand', 'serverStatus', 'version', 'getName', 'aggregate',
];
export const COLLECTION_METHODS = [
  'find', 'findOne', 'aggregate', 'countDocuments', 'count', 'estimatedDocumentCount', 'distinct', 'insertOne', 'insertMany',
  'insert', 'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'remove', 'findOneAndUpdate',
  'findOneAndReplace', 'findOneAndDelete', 'bulkWrite', 'createIndex', 'createIndexes', 'dropIndex', 'dropIndexes',
  'getIndexes', 'indexes', 'drop', 'renameCollection', 'stats',
];
/** Methods a find() or aggregate() cursor accepts after the call. */
export const CURSOR_METHODS = ['sort', 'limit', 'skip', 'project', 'projection', 'hint', 'collation', 'maxTimeMS', 'comment', 'batchSize', 'count', 'toArray', 'pretty', 'explain'];
