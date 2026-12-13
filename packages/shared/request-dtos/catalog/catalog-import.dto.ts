import { z } from 'zod';
import {
  defaultDescriptionSchema,
  defaultLongDescriptionSchema,
  defaultPositionSchema,
  defaultWeightSchema,
  optionalBooleanSchema,
  optionalChapterIds1000Schema,
  optionalCodeSchema,
  optionalDateSchema,
  optionalIdSchema,
  optionalImportPositionSchema,
  optionalNameSchema,
  optionalSlugSchema,
  optionalSubjectIds100Schema,
  titleSchema,
} from '../../dtos';
import { canonicalTextKey } from '../../lib/text';
import { validateNestedUniqueness } from '../../lib/validations/array';
import { requireAtLeastOne, requireOneOfGroups } from '../../lib/validations/core';
import { validateDateRange } from '../../lib/validations/date-numeric';
import { validateUniqueReferences } from '../../lib/validations/relationship';
import { importQuestionDto } from './question-import.dto';

const defaultImportQuestionsSchema = z.array(importQuestionDto).max(5000).default([]);
export type defaultImportQuestionsType = z.infer<typeof defaultImportQuestionsSchema>;

const ImportTopicSchema = z.object({
  id: optionalIdSchema,
  title: titleSchema,
  description: defaultLongDescriptionSchema,
  position: defaultPositionSchema,
  weightPercent: defaultWeightSchema,
  questions: defaultImportQuestionsSchema,
});

const defaultImportTopicsSchema = z.array(ImportTopicSchema).max(200).default([]);
export type defaultImportTopicsType = z.infer<typeof defaultImportTopicsSchema>;

const ImportChapterSchema = z.object({
  id: optionalIdSchema,
  title: titleSchema,
  description: defaultLongDescriptionSchema,
  position: defaultPositionSchema,
  weightPercent: defaultWeightSchema,
  topics: defaultImportTopicsSchema,
});

const ImportSemesterSchema = z
  .object({
    id: optionalIdSchema,
    code: optionalCodeSchema,
    name: optionalNameSchema,
    startsOn: optionalDateSchema,
    endsOn: optionalDateSchema,
    isActive: optionalBooleanSchema,
  })
  .refine((v) => requireOneOfGroups(v, [['id'], ['code', 'name']]), {
    message: 'Semester needs id or code+name',
  })
  .refine((v) => validateDateRange(v.startsOn, v.endsOn), {
    path: ['endsOn'],
    message: 'endsOn must be after startsOn',
  });

const ImportClassSchema = z
  .object({
    id: optionalIdSchema,
    code: optionalCodeSchema,
    name: optionalNameSchema,
    semesterId: optionalIdSchema,
    isActive: optionalBooleanSchema,
  })
  .refine((v) => requireOneOfGroups(v, [['id'], ['code', 'name']]), {
    message: 'Class needs id or code+name',
  });

const ImportSubjectSchema = z
  .object({
    id: optionalIdSchema,
    slug: optionalSlugSchema,
    name: optionalNameSchema,
    description: defaultDescriptionSchema,
    isActive: optionalBooleanSchema,
  })
  .refine((v) => requireOneOfGroups(v, [['id'], ['slug', 'name']]), {
    message: 'Subject needs id or slug+name',
  });

const ImportMidtermSchema = z
  .object({
    id: optionalIdSchema,
    code: optionalCodeSchema,
    name: optionalNameSchema,
    position: optionalImportPositionSchema,
    isActive: optionalBooleanSchema,
    subjectIds: optionalSubjectIds100Schema.refine(
      (values) => values === undefined || validateUniqueReferences(values),
      { message: 'subjectIds must be unique' },
    ),
    chapterIds: optionalChapterIds1000Schema.refine(
      (values) => values === undefined || validateUniqueReferences(values),
      { message: 'chapterIds must be unique' },
    ),
  })
  .refine((v) => requireOneOfGroups(v, [['id'], ['code', 'name']]), {
    message: 'Midterm needs id or code+name',
  });

const optionalImportSemesterSchema = ImportSemesterSchema.optional();

const optionalImportClassSchema = ImportClassSchema.optional();

const optionalImportSubjectSchema = ImportSubjectSchema.optional();

const optionalImportMidtermSchema = ImportMidtermSchema.optional();

export const catalogImportDto = z
  .object({
    semesterId: optionalIdSchema,
    semester: optionalImportSemesterSchema,
    classId: optionalIdSchema,
    class: optionalImportClassSchema,
    subjectId: optionalIdSchema,
    subject: optionalImportSubjectSchema,
    midtermId: optionalIdSchema,
    midterm: optionalImportMidtermSchema,
    chapters: z.array(ImportChapterSchema).min(1).max(200),
  })
  .refine((payload) => requireAtLeastOne(payload, ['subjectId', 'subject']), {
    message: 'subjectId or subject is required',
  })
  .superRefine((payload, ctx) => {
    const chapterKey = (title: string) => canonicalTextKey(title);
    const chapterTitles = new Set<string>();
    const isChaptersUnique = validateNestedUniqueness([payload.chapters], (chapter) =>
      chapterKey(chapter.title),
    );
    payload.chapters.forEach((chapter, chapterIndex) => {
      const key = chapterKey(chapter.title);
      if (!isChaptersUnique && chapterTitles.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['chapters', chapterIndex, 'title'],
          message: `Duplicate chapter title "${chapter.title}" in this subject.`,
        });
      }
      chapterTitles.add(key);

      const topicKey = (title: string) => canonicalTextKey(title);
      const topicTitles = new Set<string>();
      const isTopicsUnique = validateNestedUniqueness([chapter.topics], (topic) =>
        topicKey(topic.title),
      );
      chapter.topics.forEach((topic, topicIndex) => {
        const key = topicKey(topic.title);
        if (!isTopicsUnique && topicTitles.has(key)) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters', chapterIndex, 'topics', topicIndex, 'title'],
            message: `Duplicate topic title "${topic.title}" in chapter "${chapter.title}".`,
          });
        }
        topicTitles.add(key);
      });
    });
  });

export type catalogImportType = z.infer<typeof catalogImportDto>;
