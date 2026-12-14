import type {
  CategoryBlueprint,
  CategorySnapshot,
  Difficulty,
  DifficultyMode,
  ExamPolicy,
  IQuestionRepository,
  ProfileSnapshot,
  QuestionFilter,
  QuestionKind,
  QuestionSnapshot,
  QuestionType,
} from 'app-domain';
import {
  BadRequestError,
  DIFFICULTY_LEVELS,
  DIFFICULTY_MODES,
  isKnownQuestionKind,
  isKnownQuestionType,
  normalizeQuestionKind,
  normalizeQuestionType,
  QUESTION_KIND_LABELS,
  QUESTION_KINDS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  ServiceUnavailableError,
  selectCurrentMidterm,
  selectQuestions,
} from 'app-domain';
import type {
  CatalogQuestion,
  Id,
  Midterm,
  practiceQueryType,
  quizScopeType,
  Subject,
} from 'app-shared';
import { examPolicy, examSecondsPerQuestion } from '../../../lib/exam-policy';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';
import { loadQuestionBank } from '../infrastructure/question-bank.file';

export interface PracticeQuestion extends QuestionSnapshot {
  categoryName: string;
}

export interface QuizSubjectOption {
  id: Id;
  slug: string;
  name: string;
}

export interface QuizChapterOption {
  id: Id;
  title: string;
  weightPercent: number;
  questionCount: number;
}

export interface QuizBlueprintFilters {
  questionKinds: Array<{ kind: QuestionKind; label: string; count: number }>;
  /** Question styles present in the scoped pool, with their display labels. */
  questionTypes: Array<{ type: QuestionType; label: string; count: number }>;
  difficulties: Array<{ level: Difficulty; count: number }>;
  difficultyModes: string[];
}

export interface QuizBlueprintResult {
  subject: string;
  subjectId?: Id;
  totalQuestions: number;
  categories: CategoryBlueprint[];
  chapters: QuizChapterOption[];
  subjects: QuizSubjectOption[];
  policy: ExamPolicy;
  filters?: QuizBlueprintFilters;
}

export interface BankStatsResult {
  total: number;
  byCategory: Array<{ categoryId: Id; count: number }>;
  byDifficulty: Array<{ difficulty: string; count: number }>;
  byType: Array<{ type: string; count: number }>;
  byQuestionKind: Array<{ questionKind: string; count: number }>;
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

/**
 * Human-friendly CSV values (`Short Q/A`, `multiple-choice`) are accepted too.
 * Unknown tokens are ignored: unlike stored rows, a filter must never fall back
 * to a default format and silently narrow the pool.
 */
function parseQuestionKinds(value: string | undefined): QuestionKind[] | undefined {
  const values = (parseCsv(value) ?? []).filter(isKnownQuestionKind);
  if (values.length === 0) return undefined;
  const kinds = [...new Set(values.map((item) => normalizeQuestionKind(item)))];
  return kinds.length > 0 ? kinds : undefined;
}

/**
 * Practice and blueprint queries accept a CSV list plus a singular alias. Both
 * go through the domain normalizer so legacy labels behave exactly like stored
 * values, while unknown tokens are discarded instead of becoming `conceptual`.
 */
function parseQuestionTypes(
  value: string | undefined,
  alias?: QuestionType,
): QuestionType[] | undefined {
  const values = [
    ...(parseCsv(value) ?? []).filter(isKnownQuestionType),
    ...(alias ? [alias] : []),
  ];
  if (values.length === 0) return undefined;
  const types = [...new Set(values.map((item) => normalizeQuestionType(item)))];
  return types.length > 0 ? types : undefined;
}

/** Apply the same style/format/level filters used by practice to blueprint rows. */
function matchesBlueprintFilters(
  row: FilterableQuestion,
  kinds: Set<QuestionKind> | null,
  types: Set<QuestionType> | null,
  level: Difficulty | null,
): boolean {
  if (kinds && !kinds.has(normalizeQuestionKind(row.questionKind ?? row.question_kind ?? 'mcq'))) {
    return false;
  }
  if (types && !types.has(normalizeQuestionType(row.type))) return false;
  if (level && String(row.difficulty).trim().toLowerCase() !== level) return false;
  return true;
}

function normalizeMode(value: string | undefined): DifficultyMode {
  const mode = value?.trim().toLowerCase();
  return mode && (DIFFICULTY_MODES as readonly string[]).includes(mode)
    ? (mode as DifficultyMode)
    : 'mixed';
}

function emptyBlueprintFilters(): QuizBlueprintFilters {
  return { questionKinds: [], questionTypes: [], difficulties: [], difficultyModes: [] };
}

type FilterableQuestion = {
  questionKind?: unknown;
  /** Accept raw catalog rows too, but never expose the snake_case key. */
  question_kind?: unknown;
  difficulty: string;
  type?: unknown;
  topicId?: Id;
  chapterId?: Id;
};

/**
 * Counts answer formats, styles and difficulty levels using faceted filtering:
 * each dimension is counted with the *other* active filters applied, so
 * clicking e.g. "Easy" or "Conceptual" never erases the counts on sibling options.
 */
function buildBlueprintFilters(
  rows: FilterableQuestion[],
  allowedKinds: Set<QuestionKind> | null = null,
  allowedTypes: Set<QuestionType> | null = null,
  requiredLevel: Difficulty | null = null,
): QuizBlueprintFilters {
  const kindCounts = new Map<QuestionKind, number>();
  const typeCounts = new Map<QuestionType, number>();
  const levelCounts = new Map<Difficulty, number>();
  for (const row of rows) {
    if (matchesBlueprintFilters(row, null, allowedTypes, requiredLevel)) {
      const kind = normalizeQuestionKind(row.questionKind ?? row.question_kind ?? 'mcq');
      kindCounts.set(kind, (kindCounts.get(kind) ?? 0) + 1);
    }
    if (matchesBlueprintFilters(row, allowedKinds, null, requiredLevel)) {
      const type = normalizeQuestionType(row.type);
      typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
    }
    if (matchesBlueprintFilters(row, allowedKinds, allowedTypes, null)) {
      const level = String(row.difficulty).trim().toLowerCase();
      if ((DIFFICULTY_LEVELS as readonly string[]).includes(level)) {
        const difficulty = level as Difficulty;
        levelCounts.set(difficulty, (levelCounts.get(difficulty) ?? 0) + 1);
      }
    }
  }
  const presentLevels = DIFFICULTY_LEVELS.filter((level) => levelCounts.has(level));
  return {
    questionKinds: QUESTION_KINDS.filter((kind) => kindCounts.has(kind)).map((kind) => ({
      kind,
      label: QUESTION_KIND_LABELS[kind],
      count: kindCounts.get(kind) ?? 0,
    })),
    questionTypes: QUESTION_TYPES.filter((type) => typeCounts.has(type)).map((type) => ({
      type,
      label: QUESTION_TYPE_LABELS[type],
      count: typeCounts.get(type) ?? 0,
    })),
    difficulties: presentLevels.map((level) => ({ level, count: levelCounts.get(level) ?? 0 })),
    // `mixed` stays available whenever at least one level can supply questions.
    difficultyModes: presentLevels.length > 0 ? [...presentLevels, 'mixed'] : [],
  };
}

type QuestionStatRow = {
  topicId: Id;
  difficulty: string;
  type: string;
  count: number;
  /** Older RPC deployments may not expose this column at all. */
  questionKind?: string;
  question_kind?: string;
};

type BankTallyRow = {
  categoryId: Id;
  difficulty: string;
  type: string;
  questionKind?: string;
};

function toBankTallyRow(question: {
  categoryId: Id;
  difficulty: string;
  type: string;
  questionKind?: unknown;
  question_kind?: unknown;
}): BankTallyRow {
  return {
    categoryId: question.categoryId,
    difficulty: question.difficulty,
    type: question.type,
    // Legacy rows have no answer format column; they are all MCQs.
    questionKind: normalizeQuestionKind(question.questionKind ?? question.question_kind ?? 'mcq'),
  };
}

/** Map a catalog question row into the snapshot shape the selector consumes. */
function toQuestionSnapshot(question: CatalogQuestion): QuestionSnapshot {
  return {
    id: question.id,
    categoryId: question.topicId,
    subjectId: question.subjectId,
    chapterId: question.chapterId,
    topicId: question.topicId,
    concept: question.concept || '',
    difficulty: question.difficulty,
    type: question.type,
    questionKind: normalizeQuestionKind(question.questionKind),
    expectedAnswer: question.expectedAnswer ?? null,
    answerHint: question.answerHint ?? null,
    prompt: question.prompt,
    options: [...question.options],
    correctOption: question.correctOption ?? -1,
    imageUrl: question.imageUrl,
    attachmentUrl: question.attachmentUrl,
    attachmentTitle: question.attachmentTitle,
  };
}

export class QuizAppService {
  constructor(
    private readonly questions: IQuestionRepository,
    private readonly catalog?: CatalogAppService,
  ) {}

  /**
   * Active midterm for the signed-in class/semester. `listMidterms` ignores
   * caller filters for non-admins and derives the semester from the profile's
   * class, so a student cannot choose a midterm through request parameters.
   */
  private async profileMidterm(profile?: ProfileSnapshot): Promise<Midterm | null> {
    if (!this.catalog || !profile?.classId) return null;
    const midterms = await this.catalog.listMidterms(undefined, profile.classId, profile);
    const current = selectCurrentMidterm(midterms);
    return current ? (midterms.find((midterm) => midterm.id === current.id) ?? null) : null;
  }

  /** Server-derived active midterm id for self-started quiz/practice requests. */
  async resolveCurrentMidtermId(profile?: ProfileSnapshot): Promise<string | undefined> {
    return (await this.profileMidterm(profile))?.id;
  }

  private async midtermScope(
    requestedMidtermId: Id | undefined,
    profile?: ProfileSnapshot,
    options?: { trustedMidtermId?: Id | null },
  ): Promise<{ subjectIds?: Set<string>; chapterIds?: Set<string> } | null> {
    if (!this.catalog) return null;

    let midterm: Midterm | null;
    if (options?.trustedMidtermId) {
      // Assignment-backed attempts carry the midterm resolved by the server.
      midterm =
        (await this.catalog.listMidterms(undefined, undefined, profile)).find(
          (item) => item.id === options.trustedMidtermId,
        ) ?? null;
      if (!midterm) {
        throw new BadRequestError('The assigned midterm does not exist.');
      }
      if (!midterm.isActive) {
        throw new BadRequestError('The assigned midterm is not active.');
      }
    } else if (profile && profile.role !== 'admin' && profile.classId) {
      // Students never get to pick a midterm or semester via the request.
      midterm = await this.profileMidterm(profile);
    } else if (requestedMidtermId) {
      // Legacy explicit selection remains available to callers without a class.
      midterm =
        (await this.catalog.listMidterms(undefined, undefined, profile)).find(
          (item) => item.id === requestedMidtermId,
        ) ?? null;
      if (!midterm) {
        throw new BadRequestError('The selected midterm does not exist.');
      }
      if (!midterm.isActive) {
        throw new BadRequestError('The selected midterm is not active.');
      }
    } else {
      return null;
    }

    if (!midterm) return null;
    return {
      subjectIds: midterm.subjectIds.length > 0 ? new Set(midterm.subjectIds) : undefined,
      chapterIds: midterm.chapterIds.length > 0 ? new Set(midterm.chapterIds) : undefined,
    };
  }

  /** Resolve a subject that is actually inside the selected midterm's scope. */
  private async resolveScopedSubject(
    midterm: { subjectIds?: Set<string> } | null,
    requestedId: Id | undefined,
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
      // Only subjects available to this caller may satisfy the midterm. Widening
      // to the whole catalog would leak subjects outside the student's class.
      const classSubjects = await this.catalog.listSubjects(profile?.classId ?? undefined);
      return classSubjects.find((subject) => subject.isActive && allowed.has(subject.id)) ?? null;
    }

    return this.catalog.resolveSubject(profile, undefined);
  }

  async getBlueprint(
    profile?: ProfileSnapshot,
    scope: quizScopeType = {},
  ): Promise<QuizBlueprintResult> {
    // Styles/formats/modes come from the signed-in blueprint UI, never from the
    // catalog query. Unknown tokens are dropped by the parsers, so only known
    // values can narrow the pool.
    const questionKinds = parseQuestionKinds(scope.questionKinds);
    const types = parseQuestionTypes(scope.types, scope.type);
    const difficultyMode = normalizeMode(scope.difficultyMode);
    const allowedKinds = questionKinds ? new Set(questionKinds) : null;
    const allowedTypes = types ? new Set(types) : null;
    const requiredLevel = difficultyMode === 'mixed' ? null : difficultyMode;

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
          questionCount: chapter.topics.reduce((sum, topic) => sum + (topic.questionCount ?? 0), 0),
        }));
        const topicIds = new Set(
          chapters.flatMap((chapter) => chapter.topics.map((topic) => topic.id)),
        );
        const scopedRows = await this.scopedCatalogQuestions(subject.id, topicIds);
        const filteredRows = scopedRows.filter((row) =>
          matchesBlueprintFilters(row, allowedKinds, allowedTypes, requiredLevel),
        );

        // Counts, weights and filters all describe the same filtered pool. The
        // tree still supplies positions and weights; question totals come from
        // the bank rows so a selected style visibly changes every number.
        const topicChapter = new Map<string, string>();
        for (const chapter of chapters) {
          for (const topic of chapter.topics) topicChapter.set(topic.id, chapter.id);
        }
        const topicCounts = new Map<string, number>();
        const chapterCounts = new Map<string, number>();
        for (const row of filteredRows) {
          if (row.topicId) {
            topicCounts.set(row.topicId, (topicCounts.get(row.topicId) ?? 0) + 1);
          }
          const chapterId =
            row.chapterId ?? (row.topicId ? topicChapter.get(row.topicId) : undefined);
          if (chapterId) {
            chapterCounts.set(chapterId, (chapterCounts.get(chapterId) ?? 0) + 1);
          }
        }

        return {
          subject: subject.name,
          subjectId: subject.id,
          totalQuestions: filteredRows.length,
          categories: categories.map((category) => ({
            ...category,
            questionCount: topicCounts.get(category.id) ?? 0,
          })),
          chapters: chapterOptions.map((chapter) => ({
            ...chapter,
            questionCount: chapterCounts.get(chapter.id) ?? 0,
          })),
          subjects: subjectOptions,
          policy: { ...examPolicy },
          filters: buildBlueprintFilters(scopedRows, allowedKinds, allowedTypes, requiredLevel),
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
        filters: emptyBlueprintFilters(),
      };
    }

    const [categories, questions] = await Promise.all([
      this.questions.listCategories(),
      this.questions.listQuestions(),
    ]);
    const filteredQuestions = questions.filter((row) =>
      matchesBlueprintFilters(row, allowedKinds, allowedTypes, requiredLevel),
    );
    const counts = new Map<string, number>();
    for (const question of filteredQuestions) {
      counts.set(question.categoryId, (counts.get(question.categoryId) ?? 0) + 1);
    }

    return {
      subject: loadQuestionBank().subject,
      totalQuestions: filteredQuestions.length,
      categories: categories.map((category) => ({
        ...category,
        questionCount: counts.get(category.id) ?? 0,
      })),
      chapters: [],
      subjects: subjectOptions,
      policy: { ...examPolicy },
      filters: buildBlueprintFilters(questions, allowedKinds, allowedTypes, requiredLevel),
    };
  }

  /** Catalog-backed paths only run when a catalog is wired in. */
  private requireCatalog(): CatalogAppService {
    if (!this.catalog) {
      throw new ServiceUnavailableError('The question catalog is not available.');
    }
    return this.catalog;
  }

  /** Only rows belonging to the blueprint's chapters/topics feed its filters. */
  private async scopedCatalogQuestions(
    subjectId: Id,
    topicIds: Set<string>,
  ): Promise<FilterableQuestion[]> {
    if (topicIds.size === 0) return [];
    const result = await this.requireCatalog().listQuestions({ subjectId });
    const rows = Array.isArray(result) ? result : result.items;
    return rows.filter((question) => topicIds.has(question.topicId));
  }

  async getPractice(
    query: practiceQueryType,
    profile?: ProfileSnapshot,
    options?: { trustedMidtermId?: Id | null },
  ): Promise<{ count: number; questions: PracticeQuestion[]; secondsPerQuestion: number }> {
    const midterm = await this.midtermScope(query.midtermId, profile, options);
    const questionKinds = parseQuestionKinds(query.questionKinds);
    const types = parseQuestionTypes(query.types, query.type);
    const difficultyMode = normalizeMode(query.difficultyMode);
    const filter: QuestionFilter = { questionKinds, types, difficultyMode };
    if (this.catalog) {
      const subject = await this.resolveScopedSubject(midterm, query.subjectId, profile);
      if (subject) {
        const tree = await this.catalog.getSubjectTree(subject.id);
        const chapters = tree.chapters
          .filter((chapter) => !query.chapterId || chapter.id === query.chapterId)
          .filter((chapter) => !midterm?.chapterIds || midterm.chapterIds.has(chapter.id));
        const requestedTopicIds = new Set(query.topicIds ? (parseCsv(query.topicIds) ?? []) : []);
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
        if (topics.length === 0)
          return { count: 0, questions: [], secondsPerQuestion: examSecondsPerQuestion() };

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
        // Server-internal snapshot: grading needs the real answers. The public
        // catalog route keeps scrubbing them for non-admin callers.
        const bankResult = await this.catalog.listQuestions(
          { subjectId: subject.id },
          { includeAnswers: true },
        );
        const bankRows = Array.isArray(bankResult) ? bankResult : bankResult.items;
        const allowedKinds = questionKinds ? new Set(questionKinds) : null;
        const allowedTypes = types ? new Set(types) : null;
        const bank = bankRows
          .filter((question) => allowed.has(question.topicId))
          // Normalise old/mixed spellings before comparing with requested formats.
          .filter(
            (question) =>
              !allowedKinds || allowedKinds.has(normalizeQuestionKind(question.questionKind)),
          )
          .filter(
            (question) => !allowedTypes || allowedTypes.has(normalizeQuestionType(question.type)),
          )
          .map(toQuestionSnapshot);
        if (bank.length < query.count) {
          throw new BadRequestError(
            `Only ${bank.length} question(s) are available for this scope; ${query.count} requested.`,
          );
        }

        // The selector applies `difficultyMode` to this kind-filtered pool and
        // falls back to the mixed supply when a specific level cannot fill it.
        const count = query.count;
        const selected = selectQuestions({ count, categories, questions: bank, filter });
        const names = new Map(categories.map((category) => [category.id, category.name]));
        return {
          count: selected.length,
          secondsPerQuestion: examSecondsPerQuestion(),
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
      return { count: 0, questions: [], secondsPerQuestion: examSecondsPerQuestion() };
    }

    const categories = await this.questions.listCategories();
    const categoryIds = parseCsv(query.categories);
    const inScope = categoryIds ? new Set(categoryIds) : null;
    // Difficulty is left to `selectQuestions` so a scarce level can fall back
    // to the mixed pool; the repository still handles kinds and categories.
    const questions = (
      await this.questions.listQuestions({ categoryIds, questionKinds, types })
    ).filter((question) => !inScope || inScope.has(question.categoryId));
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
      filter,
    });
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

    return {
      count: selected.length,
      secondsPerQuestion: examSecondsPerQuestion(),
      questions: selected.map((question) => ({
        ...question,
        categoryName: categoryNames.get(question.categoryId) ?? question.categoryId,
      })),
    };
  }

  async getBankStats(subjectId?: Id): Promise<BankStatsResult> {
    if (this.catalog) {
      // Grouped SQL calls keep the bank off the wire. Without a subjectId,
      // aggregate every live subject instead of falling back to the legacy file.
      const grouped = subjectId
        ? await this.catalog.getQuestionStats(subjectId)
        : await this.allCatalogQuestionStats();
      if (grouped) {
        const stats = this.tallyGrouped(grouped);
        // An older RPC deployment can omit `question_kind` entirely. In that
        // case the paged rows are the only source for answer-format counts.
        const hasKindColumn = grouped.some(
          (row) => row.questionKind !== undefined || row.question_kind !== undefined,
        );
        if (!hasKindColumn) {
          stats.byQuestionKind = this.tallyKinds(await this.catalogQuestionRows(subjectId));
        }
        return stats;
      }

      // RPC not deployed: fall back to the paged catalog read. Stats only need
      // raw fields; the decorated list still signs attachment URLs per question.
      return this.tallyStats(await this.catalogQuestionRows(subjectId));
    }

    if (!subjectId) {
      throw new BadRequestError('Choose a subject to view bank statistics.');
    }
    return this.tallyStats(loadQuestionBank().questions.map(toBankTallyRow));
  }

  private async allCatalogQuestionStats(): Promise<QuestionStatRow[] | null> {
    const catalog = this.requireCatalog();
    const subjects = await catalog.listSubjects();
    if (subjects.length === 0) return [];

    // One grouped query for every subject, not one statistics call per subject.
    const grouped = await catalog.getQuestionStatsForSubjects(
      subjects.map((subject) => subject.id),
    );
    if (grouped) return grouped;

    // Fallback for a pre-0018 schema whose statistics columns are missing.
    const rows: QuestionStatRow[] = [];
    for (const subject of subjects) {
      const questions = await this.catalogQuestionRows(subject.id);
      rows.push(
        ...questions.map((question) => ({
          topicId: question.categoryId,
          difficulty: question.difficulty,
          type: question.type,
          questionKind: question.questionKind,
          count: 1,
        })),
      );
    }
    return rows;
  }

  private async catalogQuestionRows(subjectId?: Id): Promise<BankTallyRow[]> {
    const result = await this.requireCatalog().listQuestions(subjectId ? { subjectId } : {});
    const rows = Array.isArray(result) ? result : result.items;
    return rows.map((question) =>
      toBankTallyRow({
        categoryId: question.topicId,
        difficulty: question.difficulty,
        type: question.type,
        questionKind: question.questionKind,
      }),
    );
  }

  private tallyKinds(
    rows: Array<{ questionKind?: string; question_kind?: string; count?: number }>,
  ): BankStatsResult['byQuestionKind'] {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const kind = normalizeQuestionKind(row.questionKind ?? row.question_kind ?? 'mcq');
      counts.set(kind, (counts.get(kind) ?? 0) + (row.count ?? 1));
    }
    return [...counts.entries()].map(([questionKind, count]) => ({ questionKind, count }));
  }

  private tallyGrouped(rows: QuestionStatRow[]): BankStatsResult {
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
      byCategory: [...categoryCounts.entries()].map(([categoryId, count]) => ({
        categoryId,
        count,
      })),
      byDifficulty: [...difficultyCounts.entries()].map(([difficulty, count]) => ({
        difficulty,
        count,
      })),
      byType: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
      byQuestionKind: this.tallyKinds(rows),
    };
  }

  private tallyStats(questions: BankTallyRow[]): BankStatsResult {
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
      byCategory: [...categoryCounts.entries()].map(([categoryId, count]) => ({
        categoryId,
        count,
      })),
      byDifficulty: [...difficultyCounts.entries()].map(([difficulty, count]) => ({
        difficulty,
        count,
      })),
      byType: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
      byQuestionKind: this.tallyKinds(questions),
    };
  }
}
