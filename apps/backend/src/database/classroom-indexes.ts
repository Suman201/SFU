import type { Connection } from 'mongoose';
import { isDeepStrictEqual } from 'node:util';

export const classroomModels = [
  'PracticeBoard',
  'BoardQuiz',
  'TeachingResource',
  'GroupRound',
  'ClassSessionWhiteboardOperation',
  'ChatReadState',
  'RecordingPlaybackProgress',
  'AssignmentSubmission',
] as const;

/** Use the schema as the source of truth for both the setup tool and production startup. */
export async function missingClassroomIndexes(connection: Connection) {
  const missing: { collection: string; fields: string[]; filter?: Record<string, unknown> }[] = [];
  for (const name of classroomModels) {
    const model = connection.model(name + 'Document');
    const collection = model.collection.collectionName;
    const actual = await connection.db!.collection(collection).listIndexes().toArray().catch((error: unknown) => {
      if ((error as { code?: number }).code === 26) return []; // Fresh database, collection does not exist yet.
      throw error;
    });
    for (const [keys, options] of model.schema.indexes()) {
      if (!options.unique) continue;
      const found = actual.some(index =>
        index.unique && !index.sparse && !index.collation &&
        isDeepStrictEqual(Object.entries(index.key), Object.entries(keys)) &&
        isDeepStrictEqual(index.partialFilterExpression, options.partialFilterExpression)
      );
      if (!found) missing.push({ collection, fields: Object.keys(keys), filter: options.partialFilterExpression });
    }
  }
  return missing;
}

export async function verifyClassroomIndexes(connection: Connection): Promise<void> {
  const missing = await missingClassroomIndexes(connection);
  if (!missing.length) return;
  const names = missing.map(item => item.collection + '(' + item.fields.join(', ') + ')');
  throw new Error('Run setup:admin-operations before serving classroom writes. Missing or incompatible unique indexes on ' + names.join(', '));
}
