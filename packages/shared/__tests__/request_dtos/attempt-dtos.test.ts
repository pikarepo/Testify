import { describe, expect, test } from 'bun:test';
import {
  attemptListQueryDto,
  exportAttemptsQueryDto,
  studentListQueryDto,
} from '../../request-dtos/analytics';
import { attemptIdParamDto, studentIdParamDto } from '../../request-dtos/analytics/id-param.dto';
import {
  extendAttemptDto,
  reviewResponseDto,
  saveProgressDto,
  startAttemptDto,
  submitAttemptDto,
  submittedAnswerDto,
  voidAttemptDto,
} from '../../request-dtos/attempt';
import { paginationQueryDto } from '../../request-dtos/catalog/pagination-query.dto';
import { studentMidtermProgressQueryDto } from '../../request-dtos/progress/student-midterm-progress-query.dto';
import { studentProgressQueryDto } from '../../request-dtos/progress/student-progress-query.dto';
import { studentReportQueryDto } from '../../request-dtos/progress/student-report-query.dto';
import { bankStatsQueryDto } from '../../request-dtos/quiz/bank-stats-query.dto';
import { practiceQueryDto } from '../../request-dtos/quiz/practice-query.dto';

const STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const SUBJECT_ID = '00000000-0000-4000-8000-000000000002';

describe('submittedAnswerDto', () => {
  test('defaults selectedOption to null and timeSpentSeconds to 0', () => {
    expect(submittedAnswerDto.parse({ questionId: 'q1' })).toEqual({
      questionId: 'q1',
      selectedOption: null,
      timeSpentSeconds: 0,
    });
  });

  test('accepts an MCQ selection', () => {
    const parsed = submittedAnswerDto.parse({ questionId: 'q1', selectedOption: 2 });
    expect(parsed.selectedOption).toBe(2);
  });

  test('accepts a free-text answer', () => {
    const parsed = submittedAnswerDto.parse({
      questionId: 'q1',
      answerText: '  Because gravity. ',
    });
    expect(parsed.answerText).toBe('Because gravity.');
  });

  test('rejects an answer with both a selection and text', () => {
    const result = submittedAnswerDto.safeParse({
      questionId: 'q1',
      selectedOption: 1,
      answerText: 'hi',
    });
    expect(result.success).toBe(false);
  });

  test('rejects a missing questionId and an out-of-range selection', () => {
    expect(submittedAnswerDto.safeParse({}).success).toBe(false);
    expect(submittedAnswerDto.safeParse({ questionId: '' }).success).toBe(false);
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', selectedOption: 4 }).success).toBe(
      false,
    );
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', selectedOption: '1' }).success).toBe(
      false,
    );
  });
});

describe('submitAttemptDto and saveProgressDto', () => {
  test('accept an empty answers list', () => {
    expect(submitAttemptDto.parse({ answers: [] }).answers).toEqual([]);
    expect(saveProgressDto.parse({ answers: [] }).answers).toEqual([]);
  });

  test('reject more than 200 answers', () => {
    const answers = Array.from({ length: 201 }, (_, index) => ({ questionId: `q${index}` }));
    expect(submitAttemptDto.safeParse({ answers }).success).toBe(false);
    expect(saveProgressDto.safeParse({ answers }).success).toBe(false);
    expect(submitAttemptDto.safeParse({ answers: answers.slice(0, 200) }).success).toBe(true);
  });

  test('saveProgressDto accepts a valid currentIndex and rejects an invalid one', () => {
    expect(saveProgressDto.parse({ answers: [], currentIndex: 4 }).currentIndex).toBe(4);
    expect(saveProgressDto.parse({ answers: [] }).currentIndex).toBeUndefined();
    expect(saveProgressDto.safeParse({ answers: [], currentIndex: -1 }).success).toBe(false);
    expect(saveProgressDto.safeParse({ answers: [], currentIndex: 1.5 }).success).toBe(false);
    expect(saveProgressDto.safeParse({ answers: [], currentIndex: '2' }).success).toBe(false);
  });

  test('saveProgressDto accepts a valid savedAt and rejects an invalid one', () => {
    expect(
      saveProgressDto.parse({ answers: [], savedAt: '2026-01-01T10:00:00.000Z' }).savedAt,
    ).toBe('2026-01-01T10:00:00.000Z');
    expect(saveProgressDto.safeParse({ answers: [], savedAt: '2026-01-01' }).success).toBe(false);
  });
});

describe('startAttemptDto', () => {
  test('fills in the default question count and difficulty mode for empty input', () => {
    const parsed = startAttemptDto.parse({});
    expect(parsed.questionCount).toBe(30);
    expect(parsed.difficultyMode).toBe('mixed');
    expect(parsed.types).toBeUndefined();
  });

  test('rejects a question count outside 1 to 200', () => {
    expect(startAttemptDto.safeParse({ questionCount: 0 }).success).toBe(false);
    expect(startAttemptDto.safeParse({ questionCount: '0' }).success).toBe(false);
    expect(startAttemptDto.safeParse({ questionCount: 201 }).success).toBe(false);
    expect(startAttemptDto.parse({ questionCount: '10' }).questionCount).toBe(10);
  });

  test('accepts topic ids and universe filters, and rejects bad ids', () => {
    const parsed = startAttemptDto.parse({ subjectId: SUBJECT_ID, topicIds: [STUDENT_ID] });
    expect(parsed.subjectId).toBe(SUBJECT_ID);
    expect(parsed.topicIds).toEqual([STUDENT_ID]);
    expect(startAttemptDto.safeParse({ subjectId: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('extendAttemptDto and reviewResponseDto', () => {
  test('extendAttemptDto coerces minutes and enforces 1 to 180', () => {
    expect(extendAttemptDto.parse({ minutes: '15' }).minutes).toBe(15);
    expect(extendAttemptDto.safeParse({ minutes: 0 }).success).toBe(false);
    expect(extendAttemptDto.safeParse({ minutes: 181 }).success).toBe(false);
  });

  test('reviewResponseDto accepts marks from 0 to 100 only', () => {
    expect(reviewResponseDto.parse({ awardedMarks: 0 }).awardedMarks).toBe(0);
    expect(reviewResponseDto.parse({ awardedMarks: 100, feedback: 'Good' }).feedback).toBe('Good');
    expect(reviewResponseDto.safeParse({ awardedMarks: -1 }).success).toBe(false);
    expect(reviewResponseDto.safeParse({ awardedMarks: 101 }).success).toBe(false);
    expect(reviewResponseDto.safeParse({ awardedMarks: '50' }).success).toBe(false);
  });
});

describe('voidAttemptDto', () => {
  test('accepts missing input and rejects a too-short reason', () => {
    expect(voidAttemptDto.parse({}).reason).toBeUndefined();
    expect(voidAttemptDto.parse({ reason: 'Cheating' }).reason).toBe('Cheating');
    expect(voidAttemptDto.safeParse({ reason: 'ab' }).success).toBe(false);
    expect(voidAttemptDto.safeParse({ reason: null }).success).toBe(false);
  });
});

describe('wrong type input for attempt DTOs', () => {
  test('submittedAnswerDto rejects null top level and wrong type fields', () => {
    expect(submittedAnswerDto.safeParse(null).success).toBe(false);
    expect(submittedAnswerDto.safeParse(undefined).success).toBe(false);
    expect(submittedAnswerDto.safeParse(42).success).toBe(false);
    expect(submittedAnswerDto.safeParse({ questionId: null }).success).toBe(false);
    expect(submittedAnswerDto.safeParse({ questionId: 42 }).success).toBe(false);
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', selectedOption: '1' }).success).toBe(
      false,
    );
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', selectedOption: true }).success).toBe(
      false,
    );
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', answerText: 42 }).success).toBe(false);
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', answerText: null }).success).toBe(true);
    expect(
      submittedAnswerDto.safeParse({ questionId: 'q1', selectedOption: undefined }).success,
    ).toBe(true);
  });

  test('startAttemptDto rejects null top level and wrong type fields', () => {
    expect(startAttemptDto.safeParse(null).success).toBe(false);
    expect(startAttemptDto.safeParse(undefined).success).toBe(false);
    expect(startAttemptDto.safeParse({ topicIds: null }).success).toBe(false);
    expect(startAttemptDto.safeParse({ topicIds: 'a,b' }).success).toBe(false);
    expect(startAttemptDto.safeParse({ topicIds: [42] }).success).toBe(false);
    expect(startAttemptDto.safeParse({ questionCount: null }).success).toBe(false);
    expect(startAttemptDto.safeParse({ questionCount: 'abc' }).success).toBe(false);
    expect(startAttemptDto.safeParse({ difficultyMode: 42 }).success).toBe(false);
  });

  test('submit and save DTOs reject null answers and null items', () => {
    expect(submitAttemptDto.safeParse(null).success).toBe(false);
    expect(submitAttemptDto.safeParse({ answers: null }).success).toBe(false);
    expect(submitAttemptDto.safeParse({ answers: 'list' }).success).toBe(false);
    expect(submitAttemptDto.safeParse({ answers: [null] }).success).toBe(false);
    expect(saveProgressDto.safeParse({ answers: undefined }).success).toBe(false);
    expect(saveProgressDto.safeParse({ answers: [{ questionId: null }] }).success).toBe(false);
  });

  test('param and query DTOs reject wrong type input', () => {
    expect(studentIdParamDto.safeParse(null).success).toBe(false);
    expect(studentIdParamDto.safeParse(42).success).toBe(false);
    expect(paginationQueryDto.safeParse(null).success).toBe(false);
    expect(paginationQueryDto.safeParse({ limit: null }).success).toBe(false);
    expect(paginationQueryDto.safeParse({ limit: 'abc' }).success).toBe(false);
    expect(practiceQueryDto.safeParse({ count: null }).success).toBe(false);
    expect(bankStatsQueryDto.safeParse({ subjectId: 42 }).success).toBe(false);
  });
});

describe('pagination and list query DTOs', () => {
  test('paginationQueryDto defaults limit to 1000 and offset to 0', () => {
    expect(paginationQueryDto.parse({})).toEqual({ limit: 1000, offset: 0 });
    expect(paginationQueryDto.parse({ limit: '10', offset: '5' })).toEqual({
      limit: 10,
      offset: 5,
    });
    expect(paginationQueryDto.safeParse({ limit: 0 }).success).toBe(false);
    expect(paginationQueryDto.safeParse({ offset: -1 }).success).toBe(false);
  });

  test('attemptListQueryDto defaults page, limit, and includeVoided', () => {
    expect(attemptListQueryDto.parse({})).toMatchObject({
      page: 1,
      limit: 20,
      includeVoided: false,
    });
    expect(attemptListQueryDto.parse({ page: '2', includeVoided: 'yes' })).toMatchObject({
      page: 2,
      includeVoided: true,
    });
    expect(attemptListQueryDto.safeParse({ page: 0 }).success).toBe(false);
    expect(attemptListQueryDto.safeParse({ status: 'graded' }).success).toBe(false);
    expect(attemptListQueryDto.safeParse({ includeVoided: 'maybe' }).success).toBe(false);
  });

  test('studentListQueryDto and exportAttemptsQueryDto accept empty input', () => {
    expect(studentListQueryDto.parse({})).toMatchObject({ page: 1, limit: 20 });
    expect(studentListQueryDto.parse({ search: ' ada ' }).search).toBe('ada');
    expect(exportAttemptsQueryDto.parse({})).toMatchObject({ includeVoided: false });
    expect(exportAttemptsQueryDto.safeParse({ studentId: 'x' }).success).toBe(false);
  });

  test('id param DTOs accept UUIDs only', () => {
    expect(studentIdParamDto.parse(STUDENT_ID)).toBe(STUDENT_ID);
    expect(attemptIdParamDto.parse(STUDENT_ID)).toBe(STUDENT_ID);
    expect(studentIdParamDto.safeParse('123').success).toBe(false);
  });
});

describe('progress and practice query DTOs', () => {
  test('studentProgressQueryDto accepts empty input and a csv subject list', () => {
    expect(studentProgressQueryDto.parse({}).subjectIds).toBeUndefined();
    expect(studentProgressQueryDto.parse({ subjectIds: 'a,b' }).subjectIds).toBe('a,b');
    expect(studentProgressQueryDto.safeParse({ midtermId: 'x' }).success).toBe(false);
  });

  test('studentMidtermProgressQueryDto requires a midterm id', () => {
    expect(studentMidtermProgressQueryDto.safeParse({}).success).toBe(false);
    expect(studentMidtermProgressQueryDto.parse({ midtermId: STUDENT_ID }).midtermId).toBe(
      STUDENT_ID,
    );
  });

  test('studentReportQueryDto and bankStatsQueryDto accept empty input', () => {
    expect(studentReportQueryDto.parse({}).midtermId).toBeUndefined();
    expect(bankStatsQueryDto.parse({}).subjectId).toBeUndefined();
    expect(bankStatsQueryDto.safeParse({ subjectId: 'x' }).success).toBe(false);
  });

  test('practiceQueryDto defaults count to 30 and difficulty mode to mixed', () => {
    expect(practiceQueryDto.parse({})).toMatchObject({ count: 30, difficultyMode: 'mixed' });
    expect(practiceQueryDto.safeParse({ count: 0 }).success).toBe(false);
  });
});

describe('blind tests: attempt rules from the contract only', () => {
  test('submittedAnswerDto accepts the first and last option indexes', () => {
    expect(submittedAnswerDto.parse({ questionId: 'q1', selectedOption: 0 }).selectedOption).toBe(
      0,
    );
    expect(submittedAnswerDto.parse({ questionId: 'q1', selectedOption: 3 }).selectedOption).toBe(
      3,
    );
  });

  test('submittedAnswerDto rejects a negative option index and negative time', () => {
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', selectedOption: -1 }).success).toBe(
      false,
    );
    expect(submittedAnswerDto.safeParse({ questionId: 'q1', timeSpentSeconds: -1 }).success).toBe(
      false,
    );
  });

  test('startAttemptDto accepts the boundary question counts 1 and 200', () => {
    expect(startAttemptDto.parse({ questionCount: 1 }).questionCount).toBe(1);
    expect(startAttemptDto.parse({ questionCount: 200 }).questionCount).toBe(200);
    expect(startAttemptDto.safeParse({ questionCount: -5 }).success).toBe(false);
  });

  test('startAttemptDto rejects duplicate category ids', () => {
    expect(startAttemptDto.safeParse({ categoryIds: [SUBJECT_ID, SUBJECT_ID] }).success).toBe(
      false,
    );
    expect(startAttemptDto.safeParse({ categoryIds: [SUBJECT_ID] }).success).toBe(true);
  });

  test('saveProgressDto rejects two answers for the same question', () => {
    expect(
      saveProgressDto.safeParse({
        answers: [
          { questionId: 'q1', selectedOption: 0 },
          { questionId: 'q1', selectedOption: 1 },
        ],
      }).success,
    ).toBe(false);
  });

  test('submitAttemptDto accepts answers for different questions', () => {
    expect(
      submitAttemptDto.safeParse({
        answers: [
          { questionId: 'q1', selectedOption: 0 },
          { questionId: 'q2', selectedOption: 1 },
        ],
      }).success,
    ).toBe(true);
  });

  test('extendAttemptDto accepts the boundary minute values 1 and 180', () => {
    expect(extendAttemptDto.parse({ minutes: 1 }).minutes).toBe(1);
    expect(extendAttemptDto.parse({ minutes: 180 }).minutes).toBe(180);
  });

  test('pagination and list queries accept their lowest valid values', () => {
    expect(paginationQueryDto.parse({ limit: 1, offset: 0 })).toEqual({ limit: 1, offset: 0 });
    expect(attemptListQueryDto.parse({ page: 1, limit: 1 })).toMatchObject({ page: 1, limit: 1 });
  });
});
