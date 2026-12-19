import { describe, expect, test } from 'bun:test';
import { saveProgressDto } from '../../request-dtos/attempt/save-progress.dto';
import { startAttemptDto } from '../../request-dtos/attempt/start-attempt.dto';
import { submitAttemptDto } from '../../request-dtos/attempt/submit-attempt.dto';
import {
  defaultAssignmentDescriptionSchema,
  defaultEmptyStudentIdsSchema,
  defaultEmptyTopicIdsSchema,
  defaultFalsePaperUploadSchema,
  defaultNullMaxAttemptsSchema,
  defaultNullMidtermIdSchema,
  defaultQuizAssignmentTypeSchema,
  defaultTrueIsActiveSchema,
  defaultTrueIsMarkedSchema,
  defaultTrueTargetAllSchema,
  myAssignmentQueryDto,
  optionalChapterIdSchema,
  optionalDueAtSchema,
  optionalStudentIdSchema,
  quizAssignmentBaseDto,
  quizAssignmentCreateDto,
  quizAssignmentUpdateDto,
} from '../../request-dtos/catalog/assignment.dto';
import {
  chapterCreateDto,
  chapterListQueryDto,
  chapterUpdateDto,
} from '../../request-dtos/catalog/chapter.dto';
import {
  assignSubjectDto,
  classCreateDto,
  classUpdateDto,
} from '../../request-dtos/catalog/class.dto';
import {
  contentFolderCreateDto,
  contentFolderUpdateDto,
  contentLinkDto,
  contentMoveDto,
  contentUploadDto,
} from '../../request-dtos/catalog/content.dto';
import {
  midtermCreateDto,
  midtermListQueryDto,
  midtermUpdateDto,
} from '../../request-dtos/catalog/midterm.dto';
import {
  catalogQueryDto,
  classroomSelectDto,
  quizScopeQueryDto,
} from '../../request-dtos/catalog/quiz-scope-query.dto';
import { semesterCreateDto, semesterUpdateDto } from '../../request-dtos/catalog/semester.dto';
import { subjectCreateDto, subjectUpdateDto } from '../../request-dtos/catalog/subject.dto';
import {
  topicCreateDto,
  topicListQueryDto,
  topicUpdateDto,
} from '../../request-dtos/catalog/topic.dto';
import {
  enrollmentCodeCreateDto,
  enrollmentCodeListQueryDto,
  enrollmentCodeSchema,
  enrollmentCodeUpdateDto,
} from '../../request-dtos/enrollment';
import { verifyEnrollmentCodeDto } from '../../request-dtos/enrollment/verify-enrollment-code.dto';

const SEMESTER_ID = '00000000-0000-4000-8000-000000000001';
const SUBJECT_ID = '00000000-0000-4000-8000-000000000002';
const CHAPTER_ID = '00000000-0000-4000-8000-000000000003';
const CLASS_ID = '00000000-0000-4000-8000-000000000004';

describe('class DTOs', () => {
  test('classCreateDto accepts a valid class and defaults nothing extra', () => {
    expect(classCreateDto.parse({ code: 'cs-1', name: 'CS One', semesterId: SEMESTER_ID })).toEqual(
      {
        code: 'cs-1',
        name: 'CS One',
        semesterId: SEMESTER_ID,
      },
    );
  });

  test('classCreateDto rejects uppercase codes and missing fields', () => {
    expect(
      classCreateDto.safeParse({ code: 'CS-1', name: 'CS One', semesterId: SEMESTER_ID }).success,
    ).toBe(false);
    expect(classCreateDto.safeParse({ code: 'cs-1', name: 'CS One' }).success).toBe(false);
  });

  test('classUpdateDto accepts partial input and a boolean isActive only', () => {
    expect(classUpdateDto.parse({ isActive: true }).isActive).toBe(true);
    expect(classUpdateDto.safeParse({ isActive: 'yes' }).success).toBe(false);
  });

  test('assignSubjectDto requires a class id', () => {
    expect(assignSubjectDto.parse({ classId: CLASS_ID }).classId).toBe(CLASS_ID);
    expect(assignSubjectDto.safeParse({}).success).toBe(false);
  });
});

describe('subject and semester DTOs', () => {
  test('subjectCreateDto defaults the description to an empty string', () => {
    expect(subjectCreateDto.parse({ slug: 'physics-101', name: 'Physics 101' }).description).toBe(
      '',
    );
    expect(subjectCreateDto.safeParse({ slug: 'Physics 101', name: 'Physics 101' }).success).toBe(
      false,
    );
  });

  test('subjectUpdateDto accepts partial input', () => {
    expect(subjectUpdateDto.parse({ name: 'Physics' }).name).toBe('Physics');
  });

  test('semesterCreateDto accepts calendar dates and rejects invalid ones', () => {
    const startsOn = new Date('2026-09-01T00:00:00.000Z');
    expect(semesterCreateDto.parse({ code: 'fall-26', name: 'Fall 2026', startsOn }).startsOn).toBe(
      startsOn,
    );
    expect(
      semesterCreateDto.safeParse({ code: 'fall-26', name: 'Fall 2026', startsOn: '2026-09-01' })
        .success,
    ).toBe(false);
    expect(
      semesterCreateDto.safeParse({
        code: 'fall-26',
        name: 'Fall 2026',
        startsOn: new Date(Number.NaN),
      }).success,
    ).toBe(false);
  });

  test('semesterUpdateDto allows null dates to clear them', () => {
    expect(semesterUpdateDto.parse({ startsOn: null }).startsOn).toBeNull();
    expect(semesterUpdateDto.parse({ endsOn: null }).endsOn).toBeNull();
    expect(semesterUpdateDto.safeParse({}).success).toBe(false);
  });
});

describe('chapter and topic DTOs', () => {
  test('chapterCreateDto fills description and position defaults', () => {
    const parsed = chapterCreateDto.parse({
      subjectId: SUBJECT_ID,
      title: 'Motion',
      weightPercent: 25,
    });
    expect(parsed).toMatchObject({ description: '', position: 0, weightPercent: 25 });
    expect(chapterCreateDto.safeParse({ title: 'Motion', weightPercent: 25 }).success).toBe(false);
  });

  test('chapterUpdateDto accepts partial input without a subject id', () => {
    expect(chapterUpdateDto.parse({ title: 'New Title' }).title).toBe('New Title');
  });

  test('chapterListQueryDto and topicListQueryDto default pagination', () => {
    expect(chapterListQueryDto.parse({})).toMatchObject({ limit: 1000, offset: 0 });
    expect(topicListQueryDto.parse({ chapterId: CHAPTER_ID }).chapterId).toBe(CHAPTER_ID);
  });

  test('topicCreateDto accepts a valid topic and requires weightPercent', () => {
    const parsed = topicCreateDto.parse({
      chapterId: CHAPTER_ID,
      title: 'Topic One',
      weightPercent: 25,
    });
    expect(parsed).toMatchObject({ chapterId: CHAPTER_ID, position: 0 });
    expect(topicCreateDto.safeParse({ chapterId: CHAPTER_ID, title: 'Topic One' }).success).toBe(
      false,
    );
  });

  test('topicUpdateDto accepts partial input', () => {
    expect(topicUpdateDto.parse({ weightPercent: 40 }).weightPercent).toBe(40);
    expect(topicUpdateDto.safeParse({}).success).toBe(false);
  });

  test('update DTOs reject empty input', () => {
    expect(chapterUpdateDto.safeParse({}).success).toBe(false);
    expect(subjectUpdateDto.safeParse({}).success).toBe(false);
    expect(classUpdateDto.safeParse({}).success).toBe(false);
    expect(midtermUpdateDto.safeParse({ subjectIds: [SUBJECT_ID, SUBJECT_ID] }).success).toBe(
      false,
    );
  });
});

describe('midterm DTOs', () => {
  test('midtermCreateDto fills position, activity, and id list defaults', () => {
    expect(
      midtermCreateDto.parse({ semesterId: SEMESTER_ID, code: 'mid-1', name: 'Midterm 1' }),
    ).toEqual({
      semesterId: SEMESTER_ID,
      code: 'mid-1',
      name: 'Midterm 1',
      position: 0,
      isActive: true,
      subjectIds: [],
      chapterIds: [],
    });
  });

  test('midtermUpdateDto rejects empty input and accepts one field', () => {
    expect(midtermUpdateDto.safeParse({}).success).toBe(false);
    expect(midtermUpdateDto.parse({ name: 'Final' }).name).toBe('Final');
  });

  test('midtermListQueryDto accepts empty input', () => {
    expect(midtermListQueryDto.parse({}).semesterId).toBeUndefined();
    expect(midtermListQueryDto.safeParse({ classId: 'x' }).success).toBe(false);
  });
});

describe('content DTOs', () => {
  test('contentLinkDto accepts link and note kinds only', () => {
    expect(
      contentLinkDto.parse({ title: 'Notes', kind: 'link', url: 'https://example.com' }).kind,
    ).toBe('link');
    expect(contentLinkDto.parse({ title: 'Notes', kind: 'note' }).kind).toBe('note');
    expect(contentLinkDto.safeParse({ title: 'Notes', kind: 'pdf' }).success).toBe(false);
  });

  test('contentUploadDto requires a title', () => {
    expect(contentUploadDto.parse({ title: 'File' }).title).toBe('File');
    expect(contentUploadDto.safeParse({}).success).toBe(false);
  });

  test('folder DTOs require a trimmed 1-120 character name', () => {
    expect(contentFolderCreateDto.parse({ name: '  Week 1  ' }).name).toBe('Week 1');
    expect(contentFolderCreateDto.safeParse({ name: '   ' }).success).toBe(false);
    expect(contentFolderUpdateDto.safeParse({ name: 'x'.repeat(121) }).success).toBe(false);
  });

  test('contentLinkDto accepts an optional folder id', () => {
    expect(
      contentLinkDto.parse({ title: 'Notes', kind: 'link', folderId: CHAPTER_ID }).folderId,
    ).toBe(CHAPTER_ID);
    expect(
      contentLinkDto.safeParse({ title: 'Notes', kind: 'link', folderId: 'not-a-uuid' }).success,
    ).toBe(false);
  });

  test('contentMoveDto accepts a folder id or null for the chapter root', () => {
    expect(contentMoveDto.parse({ folderId: CHAPTER_ID }).folderId).toBe(CHAPTER_ID);
    expect(contentMoveDto.parse({ folderId: null }).folderId).toBeNull();
    expect(contentMoveDto.safeParse({ folderId: 'bad' }).success).toBe(false);
  });
});

describe('quiz scope query DTOs', () => {
  test('classroomSelectDto requires both ids', () => {
    expect(classroomSelectDto.parse({ semesterId: SEMESTER_ID, classId: CLASS_ID }).classId).toBe(
      CLASS_ID,
    );
    expect(classroomSelectDto.safeParse({ semesterId: SEMESTER_ID }).success).toBe(false);
  });

  test('catalogQueryDto and quizScopeQueryDto accept empty input', () => {
    expect(catalogQueryDto.parse({}).semesterId).toBeUndefined();
    expect(quizScopeQueryDto.parse({}).subjectId).toBeUndefined();
    expect(quizScopeQueryDto.parse({ type: 'direct' }).type).toBe('direct');
    expect(quizScopeQueryDto.safeParse({ type: 'essay' }).success).toBe(false);
  });
});

describe('quiz assignment DTOs', () => {
  test('quizAssignmentCreateDto fills the documented defaults', () => {
    const parsed = quizAssignmentCreateDto.parse({
      title: 'Quiz one',
      classId: CLASS_ID,
      subjectId: SUBJECT_ID,
    });
    expect(parsed).toMatchObject({
      description: '',
      midtermId: null,
      topicIds: [],
      questionCount: 30,
      difficultyMode: 'mixed',
      isActive: true,
      isMarked: true,
      targetAll: true,
      studentIds: [],
      paperUploadEnabled: false,
      assignmentType: 'quiz',
      maxAttempts: null,
    });
  });

  test('quizAssignmentCreateDto requires title, class id, and subject id', () => {
    expect(
      quizAssignmentCreateDto.safeParse({ title: 'Quiz one', subjectId: SUBJECT_ID }).success,
    ).toBe(false);
    expect(
      quizAssignmentCreateDto.safeParse({ title: 'Quiz one', classId: CLASS_ID }).success,
    ).toBe(false);
    expect(
      quizAssignmentCreateDto.safeParse({
        title: 'Quiz one',
        classId: CLASS_ID,
        subjectId: SUBJECT_ID,
        questionCount: 0,
      }).success,
    ).toBe(false);
  });

  test('quizAssignmentUpdateDto rejects empty input and accepts one field', () => {
    expect(quizAssignmentUpdateDto.safeParse({}).success).toBe(false);
    expect(quizAssignmentUpdateDto.parse({ title: 'Renamed' }).title).toBe('Renamed');
  });

  test('myAssignmentQueryDto accepts empty input', () => {
    expect(myAssignmentQueryDto.parse({}).midtermId).toBeUndefined();
  });

  test('assignment and attempt DTOs reject duplicate ids and answers', () => {
    expect(
      quizAssignmentCreateDto.safeParse({
        title: 'Quiz',
        classId: CLASS_ID,
        subjectId: SUBJECT_ID,
        studentIds: [SUBJECT_ID, SUBJECT_ID],
      }).success,
    ).toBe(false);
    expect(startAttemptDto.safeParse({ topicIds: [SUBJECT_ID, SUBJECT_ID] }).success).toBe(false);
    expect(startAttemptDto.safeParse({ topicIds: [SUBJECT_ID] }).success).toBe(true);
    expect(
      submitAttemptDto.safeParse({
        answers: [
          { questionId: 'q1', selectedOption: 0 },
          { questionId: 'q1', selectedOption: 1 },
        ],
      }).success,
    ).toBe(false);
    expect(
      saveProgressDto.safeParse({
        answers: [
          { questionId: 'q1', selectedOption: 0 },
          { questionId: 'q2', selectedOption: 1 },
        ],
      }).success,
    ).toBe(true);
    expect(quizScopeQueryDto.safeParse({ topicIds: 'a,a' }).success).toBe(false);
    expect(quizScopeQueryDto.safeParse({ topicIds: 'a,b' }).success).toBe(true);
  });
});

describe('wrong type input for catalog DTOs', () => {
  test('object DTOs reject null, undefined, strings and arrays at the top level', () => {
    const dtos = [
      classCreateDto,
      subjectCreateDto,
      chapterCreateDto,
      semesterCreateDto,
      midtermUpdateDto,
    ];
    const wrongInputs: unknown[] = [null, undefined, 'text', 42, true, []];
    for (const dto of dtos) {
      for (const input of wrongInputs) {
        expect(dto.safeParse(input).success).toBe(false);
      }
    }
  });

  test('create DTOs reject null, number and boolean field values', () => {
    expect(
      classCreateDto.safeParse({ code: null, name: 'CS One', semesterId: SEMESTER_ID }).success,
    ).toBe(false);
    expect(
      classCreateDto.safeParse({ code: 42, name: 'CS One', semesterId: SEMESTER_ID }).success,
    ).toBe(false);
    expect(
      classCreateDto.safeParse({ code: true, name: 'CS One', semesterId: SEMESTER_ID }).success,
    ).toBe(false);
    expect(subjectCreateDto.safeParse({ slug: null, name: 'Physics' }).success).toBe(false);
    expect(subjectCreateDto.safeParse({ slug: 'physics', name: undefined }).success).toBe(false);
    expect(
      chapterCreateDto.safeParse({ subjectId: SUBJECT_ID, title: null, weightPercent: 25 }).success,
    ).toBe(false);
    expect(
      chapterCreateDto.safeParse({ subjectId: SUBJECT_ID, title: 42, weightPercent: 25 }).success,
    ).toBe(false);
  });

  test('update DTOs reject null and undefined for single-value fields', () => {
    expect(classUpdateDto.safeParse({ isActive: null }).success).toBe(false);
    expect(classUpdateDto.safeParse({ code: undefined }).success).toBe(false);
    expect(midtermUpdateDto.safeParse({ name: undefined }).success).toBe(false);
    expect(midtermUpdateDto.safeParse({ subjectIds: null }).success).toBe(false);
    expect(midtermUpdateDto.safeParse({ subjectIds: SUBJECT_ID }).success).toBe(false);
  });

  test('semester DTOs reject string dates and accept null only on update', () => {
    expect(
      semesterCreateDto.safeParse({
        code: 'fall-26',
        name: 'Fall 2026',
        startsOn: null,
        endsOn: null,
      }).success,
    ).toBe(false);
    expect(semesterUpdateDto.safeParse({ startsOn: undefined }).success).toBe(false);
    expect(semesterUpdateDto.safeParse({ startsOn: '2026-09-01' }).success).toBe(false);
    expect(semesterUpdateDto.safeParse({ startsOn: null }).success).toBe(true);
  });
});

describe('enrollment code DTOs', () => {
  test('enrollmentCodeSchema enforces length and charset', () => {
    expect(enrollmentCodeSchema.parse('ABC-123')).toBe('ABC-123');
    expect(enrollmentCodeSchema.safeParse('abc').success).toBe(false);
    expect(enrollmentCodeSchema.safeParse('bad code!').success).toBe(false);
    expect(enrollmentCodeSchema.safeParse('under_score1').success).toBe(false);
  });

  test('enrollmentCodeCreateDto requires a class id and defaults the label', () => {
    expect(enrollmentCodeCreateDto.parse({ classId: CLASS_ID })).toMatchObject({ label: '' });
    expect(
      enrollmentCodeCreateDto.parse({ classId: CLASS_ID, code: 'ABC-123', maxUses: 5 }).maxUses,
    ).toBe(5);
    expect(
      enrollmentCodeCreateDto.safeParse({ classId: CLASS_ID, code: 'bad code!' }).success,
    ).toBe(false);
    expect(enrollmentCodeCreateDto.safeParse({ classId: CLASS_ID, maxUses: 0 }).success).toBe(
      false,
    );
  });

  test('enrollmentCodeCreateDto accepts a null expiry and rejects a bad datetime', () => {
    expect(
      enrollmentCodeCreateDto.parse({ classId: CLASS_ID, expiresAt: null }).expiresAt,
    ).toBeNull();
    expect(
      enrollmentCodeCreateDto.parse({ classId: CLASS_ID, expiresAt: '2027-01-01T00:00:00.000Z' })
        .expiresAt,
    ).toBe('2027-01-01T00:00:00.000Z');
    expect(
      enrollmentCodeCreateDto.safeParse({ classId: CLASS_ID, expiresAt: '2027-01-01' }).success,
    ).toBe(false);
  });

  test('enrollmentCodeUpdateDto rejects empty input', () => {
    expect(enrollmentCodeUpdateDto.safeParse({}).success).toBe(false);
    expect(enrollmentCodeUpdateDto.parse({ isActive: false }).isActive).toBe(false);
    expect(enrollmentCodeUpdateDto.parse({ expiresAt: null }).expiresAt).toBeNull();
  });

  test('enrollmentCodeListQueryDto accepts the class filter', () => {
    expect(enrollmentCodeListQueryDto.parse({ classId: CLASS_ID }).classId).toBe(CLASS_ID);
    expect(enrollmentCodeListQueryDto.safeParse({ classId: 'x' }).success).toBe(false);
  });

  test('verifyEnrollmentCodeDto enforces the input code length', () => {
    expect(verifyEnrollmentCodeDto.parse({ code: 'ABCD-1234' }).code).toBe('ABCD-1234');
    expect(verifyEnrollmentCodeDto.safeParse({ code: 'abc' }).success).toBe(false);
    expect(verifyEnrollmentCodeDto.safeParse({ code: '   ab   ' }).success).toBe(false);
  });
});

describe('blind tests: quizAssignmentBaseDto and its field variants', () => {
  const baseInput = {
    title: 'Quiz one',
    classId: CLASS_ID,
    midtermId: null,
    studentId: null,
    subjectId: SUBJECT_ID,
    chapterId: null,
    topicIds: [],
    questionCount: 30,
    isActive: true,
    isMarked: true,
    targetAll: true,
    studentIds: [],
    paperUploadEnabled: false,
  };

  test('quizAssignmentBaseDto accepts a full shape and fills difficulty mode', () => {
    const parsed = quizAssignmentBaseDto.parse(baseInput);
    expect(parsed).toMatchObject({ title: 'Quiz one', difficultyMode: 'mixed', topicIds: [] });
  });

  test('quizAssignmentBaseDto rejects duplicate topic ids and a null top level', () => {
    expect(
      quizAssignmentBaseDto.safeParse({ ...baseInput, topicIds: [SUBJECT_ID, SUBJECT_ID] }).success,
    ).toBe(false);
    expect(quizAssignmentBaseDto.safeParse(null).success).toBe(false);
    expect(quizAssignmentBaseDto.safeParse({ ...baseInput, title: 'Q' }).success).toBe(false);
  });

  test('default field variants fill their defaults', () => {
    expect(defaultAssignmentDescriptionSchema.parse(undefined)).toBe('');
    expect(defaultNullMidtermIdSchema.parse(undefined)).toBeNull();
    expect(defaultNullMidtermIdSchema.parse(null)).toBeNull();
    expect(defaultEmptyTopicIdsSchema.parse(undefined)).toEqual([]);
    expect(defaultEmptyStudentIdsSchema.parse(undefined)).toEqual([]);
    expect(defaultTrueIsActiveSchema.parse(undefined)).toBe(true);
    expect(defaultTrueIsMarkedSchema.parse(undefined)).toBe(true);
    expect(defaultTrueTargetAllSchema.parse(undefined)).toBe(true);
    expect(defaultFalsePaperUploadSchema.parse(undefined)).toBe(false);
    expect(defaultQuizAssignmentTypeSchema.parse(undefined)).toBe('quiz');
    expect(defaultNullMaxAttemptsSchema.parse(undefined)).toBeNull();
  });

  test('optional field variants accept undefined', () => {
    expect(optionalStudentIdSchema.parse(undefined)).toBeUndefined();
    expect(optionalStudentIdSchema.parse(null)).toBeNull();
    expect(optionalChapterIdSchema.parse(undefined)).toBeUndefined();
    expect(optionalChapterIdSchema.parse(null)).toBeNull();
    expect(optionalDueAtSchema.parse(undefined)).toBeUndefined();
    expect(optionalDueAtSchema.parse(null)).toBeNull();
  });

  test('default field variants reject wrong types', () => {
    expect(defaultTrueIsActiveSchema.safeParse(null).success).toBe(false);
    expect(defaultEmptyTopicIdsSchema.safeParse(null).success).toBe(false);
    expect(defaultQuizAssignmentTypeSchema.safeParse(null).success).toBe(false);
    expect(optionalStudentIdSchema.safeParse(42).success).toBe(false);
  });
});
