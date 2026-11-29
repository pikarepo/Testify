import {
  BadRequestError,
  selectQuestions,
  type CategoryBlueprint,
  type CategorySnapshot,
  type ExamPolicy,
  type IQuestionRepository,
  type ProfileSnapshot,
  type QuestionSnapshot,
} from 'app-domain';
import type { BankQuestion, PracticeQueryDTO, QuizScopeDTO, Subject } from 'app-shared';
import { examPolicy } from '../../../lib/exam-policy';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';
import { loadQuestionBank } from '../infrastructure/question-bank.file';

export interface PracticeQuestion extends QuestionSnapshot {
  categoryName: string;
}

export interface QuizSubjectOption {
  id: string;
  slug: string;
  name: string;
}

export interface QuizChapterOption {
  id: string;
  title: string;
  weightPercent: number;
  questionCount: number;
}

export interface QuizBlueprintResult {
  subject: string;
  subjectId?: string;
  totalQuestions: number;
  categories: CategoryBlueprint[];
  chapters: QuizChapterOption[];
  subjects: QuizSubjectOption[];
  policy: ExamPolicy;
}

function parseCsv(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const ids = value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  return ids.length > 0 ? ids : undefined;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

type QuestionStatRow = { topicId: string; difficulty: string; type: string; count: number };

export class QuizAppService {
  constructor(
    private readonly questions: IQuestionRepository,
    private readonly catalog?: CatalogAppService,
  ) {}

  private async midtermScope(
    midtermId: string | undefined,
    profile?: ProfileSnapshot,
  ): Promise<{ subjectIds?: Set<string>; chapterIds?: Set<string> } | null> {
    if (!midtermId || !this.catalog) return null;
    // Use the same visibility rules as the midterm list endpoint. A student
    // must not be able to select a midterm belonging to another class.
    const midterm = (await this.catalog.listMidterms(undefined, undefined, profile)).find(
      (item) => item.id === midtermId,
    );
    if (!midterm) {
      throw new BadRequestError('The selected midterm does not exist.');
    }
    if (!midterm.isActive) {
      throw new BadRequestError('The selected midterm is not active.');
    }
    return {
      subjectIds: midterm.subjectIds.length > 0 ? new Set(midterm.subjectIds) : undefined,
      chapterIds: midterm.chapterIds.length > 0 ? new Set(midterm.chapterIds) : undefined,
    };
  }

  /** Resolve a subject that is actually inside the selected midterm's scope. */
  private async resolveScopedSubject(
    midterm: { subjectIds?: Set<string> } | null,
    requestedId: string | undefined,
    profile?: ProfileSnapshot,
  ): Promise<Subject | null> {
    if (!this.catalog) return null;
    const allowed = midterm?.subjectIds;

    if (requestedId) {
      const subject = await this.catalog.resolveSubject(profile, requestedId);
      if (subject && allowed && !allowed.has(subject.id)) {
        throw new BadRequestError('The selected subject is not part of this midterm.');
      }
      return subject;
    }

    if (allowed && allowed.size > 0) {
      const classSubjects = await this.catalog.listSubjects(profile?.classId ?? undefined);
      const inScope = classSubjects.find((subject) => subject.isActive && allowed.has(subject.id));
      if (inScope) return inScope;
      const allSubjects = await this.catalog.listSubjects();
      return allSubjects.find((subject) => subject.isActive && allowed.has(subject.id)) ?? null;
    }

    return this.catalog.resolveSubject(profile, undefined);
  }

  async getBlueprint(profile?: ProfileSnapshot, scope: QuizScopeDTO = {}): Promise<QuizBlueprintResult> {
    const midterm = await this.midtermScope(scope.midtermId, profile);
    const catalogSubjects = this.catalog
      ? await this.catalog.listSubjects(profile?.classId ?? undefined)
      : [];
    const activeSubjects = catalogSubjects.filter((subject) => subject.isActive);
    const visibleSubjects =
      activeSubjects.length === 0 && profile?.classId && this.catalog
        ? (await this.catalog.listSubjects()).filter((subject) => subject.isActive)
        : activeSubjects;
    const subjectOptions: QuizSubjectOption[] = visibleSubjects
      .filter((subject) => !midterm?.subjectIds || midterm.subjectIds.has(subject.id))
      .map((subject) => ({ id: subject.id, slug: subject.slug, name: subject.name }));

    if (this.catalog) {
      const subject = await this.resolveScopedSubject(midterm, scope.subjectId, profile);
      if (subject) {
        const tree = await this.catalog.getSubjectTree(subject.id);
        const chapters = tree.chapters
          .filter((chapter) => !scope.chapterId || chapter.id === scope.chapterId)
          .filter((chapter) => !midterm?.chapterIds || midterm.chapterIds.has(chapter.id));
        const categories: CategoryBlueprint[] = chapters.flatMap((chapter) =>
          chapter.topics.map((topic) => ({
            id: topic.id,
            name: `${chapter.title} · ${topic.title}`,
            description: topic.description || chapter.title,
            weightPercent:
              scope.chapterId === undefined
                ? round((chapter.weightPercent * topic.weightPercent) / 100)
                : topic.weightPercent,
            sortOrder: chapter.position * 1000 + topic.position,
            questionCount: topic.questionCount ?? 0,
          })),
        );
        const chapterOptions: QuizChapterOption[] = chapters.map((chapter) => ({
          id: chapter.id,
          title: chapter.title,
          weightPercent: chapter.weightPercent,
          questionCount: chapter.topics.reduce(
            (sum, topic) => sum + (topic.questionCount ?? 0),
            0,
          ),
        }));

        return {
          subject: subject.name,
          subjectId: subject.id,
          totalQuestions: chapterOptions.reduce((sum, chapter) => sum + chapter.questionCount, 0),
          categories,
          chapters: chapterOptions,
          subjects: subjectOptions,
          policy: { ...examPolicy },
        };
      }
    }

    if (this.catalog) {
      // The catalog is available: never show the legacy file bank here, and
      // never show subjects/topics outside the selected midterm.
      return {
        subject: '',
        totalQuestions: 0,
        categories: [],
        chapters: [],
        subjects: subjectOptions,
        policy: { ...examPolicy },
      };
    }

    const [categories, questions] = await Promise.all([
      this.questions.listCategories(),
      this.questions.listQuestions(),
    ]);
    const counts = new Map<string, number>();
    for (const question of questions) {
      counts.set(question.categoryId, (counts.get(question.categoryId) ?? 0) + 1);
    }

    return {
      subject: loadQuestionBank().subject,
      totalQuestions: questions.length,
      categories: categories.map((category) => ({
        ...category,
        questionCount: counts.get(category.id) ?? 0,
      })),
      chapters: [],
      subjects: subjectOptions,
      policy: { ...examPolicy },
    };
  }

  async getPractice(
    query: PracticeQueryDTO,
    profile?: ProfileSnapshot,
  ): Promise<{ count: number; questions: PracticeQuestion[] }> {
    const midterm = await this.midtermScope(query.midtermId, profile);
    if (this.catalog) {
      const subject = await this.resolveScopedSubject(midterm, query.subjectId, profile);
      if (subject) {
        const tree = await this.catalog.getSubjectTree(subject.id);
        const chapters = tree.chapters
          .filter((chapter) => !query.chapterId || chapter.id === query.chapterId)
          .filter((chapter) => !midterm?.chapterIds || midterm.chapterIds.has(chapter.id));
        const requestedTopicIds = new Set(query.topicIds ? parseCsv(query.topicIds) ?? [] : []);
        const legacyIds = new Set(parseCsv(query.categories) ?? []);
        const topics = chapters.flatMap((chapter) =>
          chapter.topics
            .filter(
              (topic) =>
                (requestedTopicIds.size === 0 || requestedTopicIds.has(topic.id)) &&
                (legacyIds.size === 0 || legacyIds.has(topic.id)),
            )
            .map((topic) => ({
              topic,
              chapter,
            })),
        );
        if (topics.length === 0) return { count: 0, questions: [] };

        const categories: CategorySnapshot[] = topics.map(({ topic, chapter }) => ({
          id: topic.id,
          name: `${chapter.title} · ${topic.title}`,
          description: topic.description || chapter.title,
          weightPercent:
            query.chapterId === undefined
              ? round((chapter.weightPercent * topic.weightPercent) / 100)
              : topic.weightPercent,
          sortOrder: chapter.position * 1000 + topic.position,
        }));
        const allowed = new Set(categories.map((category) => category.id));
        const bankResult = await this.catalog.listQuestions({ subjectId: subject.id });
        const bankRows = Array.isArray(bankResult) ? bankResult : bankResult.items;
        const bank = bankRows
          .filter((question) => allowed.has(question.topicId))
          .map<QuestionSnapshot>((question) => ({
            id: question.id,
            categoryId: question.topicId,
            subjectId: question.subjectId,
            chapterId: question.chapterId,
            topicId: question.topicId,
            concept: question.concept || '',
            difficulty: question.difficulty,
            type: question.type,
            prompt: question.prompt,
            options: [...question.options],
            correctOption: question.correctOption,
            imageUrl: question.imageUrl,
            attachmentUrl: question.attachmentUrl,
            attachmentTitle: question.attachmentTitle,
          }));
        if (bank.length < query.count) {
          throw new BadRequestError(
            `Only ${bank.length} question(s) are available for this scope; ${query.count} requested.`,
          );
        }

        const count = query.count;
        const selected = selectQuestions({ count, categories, questions: bank });
        const names = new Map(categories.map((category) => [category.id, category.name]));
        return {
          count: selected.length,
          questions: selected.map((question) => ({
            ...question,
            categoryName: names.get(question.categoryId) ?? question.categoryId,
          })),
        };
      }
    }

    if (this.catalog) {
      // A midterm/subject scope with no catalog match must not silently return
      // the whole legacy bank.
      return { count: 0, questions: [] };
    }

    const categories = await this.questions.listCategories();
    const categoryIds = parseCsv(query.categories);
    const inScope = categoryIds ? new Set(categoryIds) : null;
    const questions = (await this.questions.listQuestions()).filter(
      (question) => !inScope || inScope.has(question.categoryId),
    );
    if (questions.length < query.count) {
      throw new BadRequestError(
        `Only ${questions.length} question(s) are available for this scope; ${query.count} requested.`,
      );
    }

    const count = query.count;
    const selected = selectQuestions({
      count,
      categories,
      questions,
      categoryIds,
    });
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

    return {
      count: selected.length,
      questions: selected.map((question) => ({
        ...question,
        categoryName: categoryNames.get(question.categoryId) ?? question.categoryId,
      })),
    };
  }

  async getBankStats(subjectId?: string): Promise<{
    total: number;
    byCategory: Array<{ categoryId: string; count: number }>;
    byDifficulty: Array<{ difficulty: string; count: number }>;
    byType: Array<{ type: string; count: number }>;
  }> {
    if (this.catalog) {
      // Grouped SQL calls keep the bank off the wire. Without a subjectId,
      // aggregate every live subject instead of falling back to the legacy file.
      const grouped = subjectId
        ? await this.catalog.getQuestionStats(subjectId)
        : await this.allCatalogQuestionStats();
      if (grouped) return this.tallyGrouped(grouped);

      // RPC not deployed: fall back to the paged catalog read. Stats only need
      // raw fields; the decorated list still signs attachment URLs per question.
      return this.tallyStats(await this.catalogQuestionRows(subjectId));
    }

    if (!subjectId) {
      throw new BadRequestError('Choose a subject to view bank statistics.');
    }
    return this.tallyStats(loadQuestionBank().questions);
  }

  private async allCatalogQuestionStats(): Promise<QuestionStatRow[] | null> {
    const catalog = this.catalog!;
    const subjects = await catalog.listSubjects();
    const grouped: QuestionStatRow[] = [];
    for (const subject of subjects) {
      const rows = await catalog.getQuestionStats(subject.id);
      if (rows) {
        grouped.push(...rows);
        continue;
      }
      const questions = await this.catalogQuestionRows(subject.id);
      grouped.push(
        ...questions.map((question) => ({
          topicId: question.categoryId,
          difficulty: question.difficulty,
          type: question.type,
          count: 1,
        })),
      );
    }
    return grouped;
  }

  private async catalogQuestionRows(
    subjectId?: string,
  ): Promise<Array<Pick<BankQuestion, 'categoryId' | 'difficulty' | 'type'>>> {
    const result = await this.catalog!.listQuestions(subjectId ? { subjectId } : {});
    const rows = Array.isArray(result) ? result : result.items;
    return rows.map((question) => ({
      categoryId: question.topicId,
      difficulty: question.difficulty,
      type: question.type,
    }));
  }

  private tallyGrouped(rows: QuestionStatRow[]): {
    total: number;
    byCategory: Array<{ categoryId: string; count: number }>;
    byDifficulty: Array<{ difficulty: string; count: number }>;
    byType: Array<{ type: string; count: number }>;
  } {
    const categoryCounts = new Map<string, number>();
    const difficultyCounts = new Map<string, number>();
    const typeCounts = new Map<string, number>();
    let total = 0;
    for (const row of rows) {
      total += row.count;
      categoryCounts.set(row.topicId, (categoryCounts.get(row.topicId) ?? 0) + row.count);
      difficultyCounts.set(row.difficulty, (difficultyCounts.get(row.difficulty) ?? 0) + row.count);
      typeCounts.set(row.type, (typeCounts.get(row.type) ?? 0) + row.count);
    }
    return {
      total,
      byCategory: [...categoryCounts.entries()].map(([categoryId, count]) => ({ categoryId, count })),
      byDifficulty: [...difficultyCounts.entries()].map(([difficulty, count]) => ({ difficulty, count })),
      byType: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
    };
  }

  private tallyStats(
    questions: Array<Pick<BankQuestion, 'categoryId' | 'difficulty' | 'type'>>,
  ): {
    total: number;
    byCategory: Array<{ categoryId: string; count: number }>;
    byDifficulty: Array<{ difficulty: string; count: number }>;
    byType: Array<{ type: string; count: number }>;
  } {
    const tally = (key: 'categoryId' | 'difficulty' | 'type') => {
      const counts = new Map<string, number>();
      for (const question of questions) {
        const value = String(question[key]);
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      return counts;
    };
    const categoryCounts = tally('categoryId');
    const difficultyCounts = tally('difficulty');
    const typeCounts = tally('type');
    return {
      total: questions.length,
      byCategory: [...categoryCounts.entries()].map(([categoryId, count]) => ({ categoryId, count })),
      byDifficulty: [...difficultyCounts.entries()].map(([difficulty, count]) => ({ difficulty, count })),
      byType: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
    };
  }
}
