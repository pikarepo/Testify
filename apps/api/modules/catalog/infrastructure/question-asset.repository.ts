import { execute, query, queryOne } from '../../../lib/db';
import {
  type AssetRow,
  COLUMNS,
  chunks,
  hasAssets,
  type QuestionAssetSet,
  toAssetSet,
  toRow,
  UPSERT_ASSETS,
} from './question-asset-shared';

export type { QuestionAssetSet, StoredQuestionAsset } from './question-asset-shared';

/** Question media lives in public.question_assets with cascading ownership. */
export class QuestionAssetRepository {
  async list(): Promise<Record<string, QuestionAssetSet>> {
    const rows = await query<AssetRow>(
      `select ${COLUMNS} from public.question_assets order by question_id asc`,
      [],
      'Could not load question attachments.',
    );
    const result: Record<string, QuestionAssetSet> = {};
    for (const row of rows) {
      const assets = toAssetSet(row);
      if (hasAssets(assets)) result[row.question_id] = assets;
    }
    return result;
  }

  async get(questionId: string): Promise<QuestionAssetSet> {
    const row = await queryOne<AssetRow>(
      `select ${COLUMNS} from public.question_assets where question_id = $1`,
      [questionId],
      'Could not load question attachments.',
    );
    return row ? toAssetSet(row) : {};
  }

  /**
   * Strict (non-swallowing) question-id lookup for destructive flows. The
   * catalog repository degrades read errors to [], which would make cleanup
   * look like a no-op while the cascading delete still removes live rows.
   */
  async findQuestionIds(scope: {
    subjectId?: string;
    chapterId?: string;
    topicId?: string;
  }): Promise<string[]> {
    const filters: string[] = [];
    const values: unknown[] = [];
    const add = (column: string, value: string | undefined) => {
      if (!value) return;
      values.push(value);
      filters.push(`${column} = $${values.length}`);
    };
    add('subject_id', scope.subjectId);
    add('chapter_id', scope.chapterId);
    add('topic_id', scope.topicId);

    const rows = await query<{ id: string }>(
      `select id from public.questions
       ${filters.length > 0 ? `where ${filters.join(' and ')}` : ''}
       order by id asc`,
      values,
      'Could not load questions for attachment cleanup.',
    );
    return rows.map((row) => row.id);
  }

  /** Read-only attachment discovery for a set of question IDs. */
  async listForQuestions(
    questionIds: string[],
  ): Promise<Array<{ questionId: string; assets: QuestionAssetSet }>> {
    const result: Array<{ questionId: string; assets: QuestionAssetSet }> = [];
    for (const chunk of chunks([...new Set(questionIds)], 500)) {
      const rows = await query<AssetRow>(
        `select ${COLUMNS} from public.question_assets
         where question_id = any($1::uuid[])
         order by question_id asc`,
        [chunk],
        'Could not load question attachments.',
      );
      for (const row of rows) {
        const assets = toAssetSet(row);
        if (hasAssets(assets)) result.push({ questionId: row.question_id, assets });
      }
    }
    return result;
  }

  /** Storage paths that would become orphaned if these questions were removed. */
  async collectPathsForScope(scope: {
    subjectId?: string;
    chapterId?: string;
    topicId?: string;
  }): Promise<string[]> {
    const entries = await this.listForQuestions(await this.findQuestionIds(scope));
    return entries.flatMap(({ assets }) =>
      [assets.image?.path, assets.pdf?.path].filter((path): path is string => Boolean(path)),
    );
  }

  /** Remove attachment rows only for the supplied question IDs. */
  async removeMany(
    questionIds: string[],
  ): Promise<Array<{ questionId: string; assets: QuestionAssetSet }>> {
    const ids = [...new Set(questionIds)];
    if (ids.length === 0) return [];
    const removed = await this.listForQuestions(ids);
    for (const chunk of chunks(ids, 500)) {
      await execute(
        'delete from public.question_assets where question_id = any($1::uuid[])',
        [chunk],
        'Could not remove question attachments.',
      );
    }
    return removed;
  }

  async save(questionId: string, assets: QuestionAssetSet): Promise<void> {
    if (!hasAssets(assets)) {
      await execute(
        'delete from public.question_assets where question_id = $1',
        [questionId],
        'Could not clear question attachments.',
      );
      return;
    }
    await execute(
      UPSERT_ASSETS,
      [JSON.stringify([toRow(questionId, assets)])],
      'Could not save question attachments.',
    );
  }

  /**
   * Upserts a map of assets. No global prune: a truncated map must never be
   * able to delete live attachments. Row removal is scoped to explicit question
   * IDs via remove()/removeMany() (and cascades when questions are deleted).
   */
  async saveAll(assets: Record<string, QuestionAssetSet>): Promise<void> {
    const entries = Object.entries(assets).filter(([, value]) => hasAssets(value));
    if (entries.length === 0) return;

    await execute(
      UPSERT_ASSETS,
      [JSON.stringify(entries.map(([questionId, value]) => toRow(questionId, value)))],
      'Could not save question attachments.',
    );
  }

  async remove(questionId: string): Promise<QuestionAssetSet | undefined> {
    const existing = await this.get(questionId);
    if (!hasAssets(existing)) return undefined;
    await execute(
      'delete from public.question_assets where question_id = $1',
      [questionId],
      'Could not remove question attachments.',
    );
    return existing;
  }
}
