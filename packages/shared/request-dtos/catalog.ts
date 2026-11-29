import { z } from 'zod';

const weight = () => z.coerce.number().min(0).max(100);
const position = () => z.coerce.number().int().min(0).max(10_000);

/** Query strings need explicit parsing: z.coerce.boolean() treats "false"/"0" as true. */
const booleanQuery = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  if (normalized === '') return false;
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return value;
}, z.boolean().default(false));

const normalizeTextKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

const normalizeOptionKey = (value: string) => {
  const text = normalizeTextKey(value);
  // "5", "5.0", "+5" (and other numeric spellings) must not be ambiguous.
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    const numeric = Number(text);
    if (Number.isFinite(numeric)) return `number:${numeric}`;
  }
  return `text:${text}`;
};

/** Shared by create, update, bulk and import question DTOs. */
function refineUniqueOptions(input: { options?: string[] }, ctx: z.core.$RefinementCtx): void {
  if (!Array.isArray(input.options)) return;
  const seen = new Set<string>();
  for (const option of input.options) {
    if (typeof option !== 'string') continue;
    const key = normalizeOptionKey(option);
    if (seen.has(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message:
          'Options must be unique after trimming, collapsing whitespace, case-folding and numeric normalization (e.g. "5" and "5.0").',
      });
      return;
    }
    seen.add(key);
  }
}

/**
 * Every list endpoint is bounded so a growing database cannot turn one request
 * into an unbounded read. Callers can page with `offset` and raise `limit` up
 * to the hard cap.
 */
export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(2_000).default(1_000),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export type PaginationQueryDTO = z.infer<typeof PaginationQuerySchema>;

const semesterDate = () => z.string().date();

export const SemesterCreateDTOSchema = z.object({
  code: z.string().trim().min(2).max(30).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code'),
  name: z.string().trim().min(2).max(120),
  startsOn: semesterDate().optional(),
  endsOn: semesterDate().optional(),
});

export const SemesterUpdateDTOSchema = SemesterCreateDTOSchema.partial().extend({
  // A form can clear a date by sending null; undefined still means "unchanged".
  startsOn: semesterDate().nullable().optional(),
  endsOn: semesterDate().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const ClassCreateDTOSchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code'),
  name: z.string().trim().min(2).max(120),
  semesterId: z.uuid(),
});

export const ClassUpdateDTOSchema = ClassCreateDTOSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const SubjectCreateDTOSchema = z.object({
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug'),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).default(''),
});

export const SubjectUpdateDTOSchema = SubjectCreateDTOSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const AssignSubjectDTOSchema = z.object({
  classId: z.uuid(),
});

/** Midterm exam periods: each mid owns separate subjects, chapters and quizzes. */
const MidtermBaseSchema = z.object({
  semesterId: z.uuid(),
  code: z.string().trim().min(2).max(30).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code'),
  name: z.string().trim().min(2).max(120),
  position: z.coerce.number().int().min(0).max(100),
  isActive: z.boolean(),
  subjectIds: z.array(z.uuid()).max(100),
  chapterIds: z.array(z.uuid()).max(1000),
});

export const MidtermCreateDTOSchema = MidtermBaseSchema.extend({
  position: MidtermBaseSchema.shape.position.default(0),
  isActive: MidtermBaseSchema.shape.isActive.default(true),
  subjectIds: MidtermBaseSchema.shape.subjectIds.default([]),
  chapterIds: MidtermBaseSchema.shape.chapterIds.default([]),
});

export const MidtermUpdateDTOSchema = MidtermBaseSchema.partial().refine(
  (input) => Object.keys(input).length > 0,
  'Provide at least one field to update',
);

export const MidtermListQuerySchema = z.object({
  semesterId: z.uuid().optional(),
  classId: z.uuid().optional(),
});

export const ChapterCreateDTOSchema = z.object({
  subjectId: z.uuid(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4_000).default(''),
  position: position().default(0),
  weightPercent: weight(),
});

export const ChapterUpdateDTOSchema = ChapterCreateDTOSchema.partial().omit({ subjectId: true });

export const TopicCreateDTOSchema = z.object({
  chapterId: z.uuid(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4_000).default(''),
  position: position().default(0),
  weightPercent: weight(),
});

export const TopicUpdateDTOSchema = TopicCreateDTOSchema.partial().omit({ chapterId: true });

const QuestionBaseSchema = z.object({
  subjectId: z.uuid(),
  chapterId: z.uuid(),
  topicId: z.uuid(),
  prompt: z.string().trim().min(10).max(600),
  concept: z.string().trim().max(120).default(''),
  difficulty: z.enum(['easy', 'moderate', 'difficult']),
  type: z.enum(['conceptual', 'scenario', 'application', 'analytical']),
  options: z.array(z.string().trim().min(1).max(200)).length(4),
  correctOption: z.number().int().min(0).max(3),
  position: position().default(0),
});

export const QuestionCreateDTOSchema = QuestionBaseSchema.superRefine(refineUniqueOptions);

export const QuestionUpdateDTOSchema = QuestionBaseSchema.partial()
  .omit({ subjectId: true })
  .superRefine(refineUniqueOptions);

export const QuestionBulkDTOSchema = z.object({
  questions: z.array(QuestionCreateDTOSchema).min(1).max(1000),
});

const ImportQuestionSchema = z.object({
  prompt: z.string().trim().min(10).max(600),
  concept: z.string().trim().max(120).default(''),
  difficulty: z.enum(['easy', 'moderate', 'difficult']).default('moderate'),
  type: z.enum(['conceptual', 'scenario', 'application', 'analytical']).default('conceptual'),
  options: z.array(z.string().trim().min(1).max(200)).length(4),
  correctOption: z.coerce.number().int().min(0).max(3),
  position: z.coerce.number().int().min(0).max(10_000).optional(),
}).superRefine(refineUniqueOptions);

const ImportTopicSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4_000).default(''),
  position: z.coerce.number().int().min(0).max(10_000).default(0),
  weightPercent: weight().default(0),
  questions: z.array(ImportQuestionSchema).max(5000).default([]),
});

const ImportChapterSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4_000).default(''),
  position: z.coerce.number().int().min(0).max(10_000).default(0),
  weightPercent: weight().default(0),
  topics: z.array(ImportTopicSchema).max(200).default([]),
});

const ImportSemesterSchema = z.object({
  id: z.uuid().optional(),
  code: z.string().trim().min(2).max(30).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code').optional(),
  name: z.string().trim().min(2).max(120).optional(),
  startsOn: z.string().date().optional(),
  endsOn: z.string().date().optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Boolean(v.id || (v.code && v.name)), 'Semester needs id or code+name');

const ImportClassSchema = z.object({
  id: z.uuid().optional(),
  code: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code').optional(),
  name: z.string().trim().min(2).max(120).optional(),
  semesterId: z.uuid().optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Boolean(v.id || (v.code && v.name)), 'Class needs id or code+name');

const ImportSubjectSchema = z.object({
  id: z.uuid().optional(),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug').optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).default(''),
  isActive: z.boolean().optional(),
}).refine((v) => Boolean(v.id || (v.slug && v.name)), 'Subject needs id or slug+name');

const ImportMidtermSchema = z.object({
  id: z.uuid().optional(),
  code: z.string().trim().min(2).max(30).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code').optional(),
  name: z.string().trim().min(2).max(120).optional(),
  position: z.coerce.number().int().min(0).max(100).optional(),
  isActive: z.boolean().optional(),
  subjectIds: z.array(z.uuid()).max(100).optional(),
  chapterIds: z.array(z.uuid()).max(1000).optional(),
}).refine((v) => Boolean(v.id || (v.code && v.name)), 'Midterm needs id or code+name');

/**
 * One-shot catalog import. Creates or reuses semester/class/subject/midterm,
 * then creates/reuses chapters and topics by title within scope and inserts
 * questions. Intended for admin bulk/incremental uploads.
 */
export const CatalogImportDTOSchema = z.object({
  semesterId: z.uuid().optional(),
  semester: ImportSemesterSchema.optional(),
  classId: z.uuid().optional(),
  class: ImportClassSchema.optional(),
  subjectId: z.uuid().optional(),
  subject: ImportSubjectSchema.optional(),
  midtermId: z.uuid().optional(),
  midterm: ImportMidtermSchema.optional(),
  chapters: z.array(ImportChapterSchema).min(1).max(200),
})
  .refine((v) => Boolean(v.subjectId || v.subject), 'subjectId or subject is required')
  .superRefine((payload, ctx) => {
    const chapterTitles = new Set<string>();
    payload.chapters.forEach((chapter, chapterIndex) => {
      const chapterKey = normalizeTextKey(chapter.title);
      if (chapterTitles.has(chapterKey)) {
        ctx.addIssue({
          code: 'custom',
          path: ['chapters', chapterIndex, 'title'],
          message: `Duplicate chapter title "${chapter.title}" in this subject.`,
        });
      }
      chapterTitles.add(chapterKey);

      const topicTitles = new Set<string>();
      chapter.topics.forEach((topic, topicIndex) => {
        const topicKey = normalizeTextKey(topic.title);
        if (topicTitles.has(topicKey)) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters', chapterIndex, 'topics', topicIndex, 'title'],
            message: `Duplicate topic title "${topic.title}" in chapter "${chapter.title}".`,
          });
        }
        topicTitles.add(topicKey);
      });
    });
  });

export type CatalogImportDTO = z.infer<typeof CatalogImportDTOSchema>;

export const ContentLinkDTOSchema = z.object({
  title: z.string().trim().min(2).max(160),
  kind: z.enum(['link', 'note']),
  url: z.string().trim().max(2000).optional(),
});

const dueAtSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Use a valid date and time');

/** Shared field definitions without defaults, so partial updates never inject them. */
const QuizAssignmentBaseSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500),
  classId: z.uuid(),
  midtermId: z.uuid().nullable(),
  studentId: z.uuid().nullable(),
  subjectId: z.uuid(),
  chapterId: z.uuid().nullable(),
  topicIds: z.array(z.uuid()).max(30),
  questionCount: z.coerce.number().int().min(1).max(200),
  dueAt: dueAtSchema.nullable(),
  isActive: z.boolean(),
});

export const QuizAssignmentCreateDTOSchema = QuizAssignmentBaseSchema.extend({
  description: QuizAssignmentBaseSchema.shape.description.default(''),
  midtermId: QuizAssignmentBaseSchema.shape.midtermId.optional().default(null),
  studentId: QuizAssignmentBaseSchema.shape.studentId.optional(),
  chapterId: QuizAssignmentBaseSchema.shape.chapterId.optional(),
  topicIds: QuizAssignmentBaseSchema.shape.topicIds.default([]),
  questionCount: QuizAssignmentBaseSchema.shape.questionCount.default(30),
  dueAt: QuizAssignmentBaseSchema.shape.dueAt.optional(),
  isActive: QuizAssignmentBaseSchema.shape.isActive.default(true),
});

export const QuizAssignmentUpdateDTOSchema = QuizAssignmentBaseSchema.partial().refine(
  (input) => Object.keys(input).length > 0,
  'Provide at least one field to update',
);

export const ClassroomSelectDTOSchema = z.object({
  semesterId: z.uuid(),
  classId: z.uuid(),
});

export const CatalogQuerySchema = z.object({
  semesterId: z.uuid().optional(),
  classId: z.uuid().optional(),
});

export const MyAssignmentQuerySchema = z.object({
  midtermId: z.uuid().optional(),
});

export const ChapterListQuerySchema = PaginationQuerySchema.extend({
  subjectId: z.uuid().optional(),
});

export const TopicListQuerySchema = PaginationQuerySchema.extend({
  chapterId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
});

export const QuestionListQuerySchema = PaginationQuerySchema.extend({
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  includeTotal: booleanQuery,
});

export const QuestionBulkDeleteQuerySchema = z.object({
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  confirm: z.literal('DELETE'),
}).refine(
  (v) => Boolean(v.subjectId || v.chapterId || v.topicId),
  'Select at least one filter (subjectId, chapterId, or topicId) before deleting MCQs.',
);

export const ContentUploadSchema = z.object({
  title: z.string().trim().min(2).max(160),
});

export const QuizScopeQuerySchema = z.object({
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicIds: z.string().max(500).optional(),
  midtermId: z.uuid().optional(),
});

export type SemesterCreateDTO = z.infer<typeof SemesterCreateDTOSchema>;
export type SemesterUpdateDTO = z.infer<typeof SemesterUpdateDTOSchema>;
export type ClassCreateDTO = z.infer<typeof ClassCreateDTOSchema>;
export type ClassUpdateDTO = z.infer<typeof ClassUpdateDTOSchema>;
export type SubjectCreateDTO = z.infer<typeof SubjectCreateDTOSchema>;
export type SubjectUpdateDTO = z.infer<typeof SubjectUpdateDTOSchema>;
export type ChapterCreateDTO = z.infer<typeof ChapterCreateDTOSchema>;
export type ChapterUpdateDTO = z.infer<typeof ChapterUpdateDTOSchema>;
export type TopicCreateDTO = z.infer<typeof TopicCreateDTOSchema>;
export type TopicUpdateDTO = z.infer<typeof TopicUpdateDTOSchema>;
export type QuestionCreateDTO = z.infer<typeof QuestionCreateDTOSchema>;
export type QuestionUpdateDTO = z.infer<typeof QuestionUpdateDTOSchema>;
export type ClassroomSelectDTO = z.infer<typeof ClassroomSelectDTOSchema>;
export type MidtermCreateDTO = z.infer<typeof MidtermCreateDTOSchema>;
export type MidtermUpdateDTO = z.infer<typeof MidtermUpdateDTOSchema>;
export type QuizScopeDTO = z.infer<typeof QuizScopeQuerySchema>;
export type QuizAssignmentCreateDTO = z.infer<typeof QuizAssignmentCreateDTOSchema>;
export type QuizAssignmentUpdateDTO = z.infer<typeof QuizAssignmentUpdateDTOSchema>;
