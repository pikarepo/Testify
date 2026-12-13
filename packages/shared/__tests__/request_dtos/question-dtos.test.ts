import { describe, expect, test } from 'bun:test';
import { catalogImportDto } from '../../request-dtos/catalog/catalog-import.dto';
import {
  questionBaseDto,
  questionBulkDeleteQueryDto,
  questionBulkDto,
  questionCreateDto,
  questionListQueryDto,
  questionUpdateDto,
} from '../../request-dtos/catalog/question.dto';
import { importQuestionDto } from '../../request-dtos/catalog/question-import.dto';
import {
  bankCategoryDto,
  bankQuestionDto,
  questionBankDto,
} from '../../request-dtos/quiz/question-bank.dto';

const SUBJECT_ID = '00000000-0000-4000-8000-000000000001';
const CHAPTER_ID = '00000000-0000-4000-8000-000000000002';
const TOPIC_ID = '00000000-0000-4000-8000-000000000003';

function mcqInput() {
  return {
    subjectId: SUBJECT_ID,
    chapterId: CHAPTER_ID,
    topicId: TOPIC_ID,
    prompt: 'What is 2 + 2?',
    difficulty: 'easy',
    type: 'direct',
    options: ['1', '2', '3', '4'],
    correctOption: 1,
  };
}

function bankQuestionInput() {
  return {
    id: 'q001',
    categoryId: 'mech',
    concept: 'Velocity',
    difficulty: 'easy',
    type: 'direct',
    prompt: 'What is velocity of a moving body?',
    options: ['a', 'b', 'c', 'd'],
    correctOption: 0,
  };
}

function validBank() {
  return {
    version: '1',
    subject: 'Physics',
    totalQuestions: 1,
    categories: [
      {
        id: 'mech',
        name: 'Mechanics',
        description: 'Motion and forces basics',
        weightPercent: 100,
        sortOrder: 0,
      },
    ],
    questions: [bankQuestionInput()],
  };
}

describe('wrong type input for question DTOs', () => {
  test('rejects a wrong type prompt, subject id, or question count', () => {
    expect(questionCreateDto.safeParse({ ...mcqInput(), prompt: 42 }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), prompt: null }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), subjectId: 42 }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), subjectId: null }).success).toBe(false);
  });

  test('rejects an MCQ with non-array or wrong type options', () => {
    expect(questionCreateDto.safeParse({ ...mcqInput(), options: null }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), options: 'abcd' }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), options: [1, 2] }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), options: {} }).success).toBe(false);
  });

  test('rejects a null, undefined or numeric top level input', () => {
    expect(questionCreateDto.safeParse(null).success).toBe(false);
    expect(questionCreateDto.safeParse(undefined).success).toBe(false);
    expect(questionCreateDto.safeParse(42).success).toBe(false);
    expect(questionUpdateDto.safeParse({ prompt: null }).success).toBe(false);
    expect(questionUpdateDto.safeParse({ prompt: undefined }).success).toBe(false);
    expect(questionUpdateDto.safeParse({ prompt: 42 }).success).toBe(false);
  });

  test('questionBulkDto rejects null or string questions and null items', () => {
    expect(questionBulkDto.safeParse({ questions: null }).success).toBe(false);
    expect(questionBulkDto.safeParse({ questions: 'list' }).success).toBe(false);
    expect(questionBulkDto.safeParse({ questions: [null] }).success).toBe(false);
    expect(questionBulkDto.safeParse({ questions: [42] }).success).toBe(false);
  });

  test('bank DTOs reject null top level, null options and wrong type ids', () => {
    expect(bankQuestionDto.safeParse(null).success).toBe(false);
    expect(bankQuestionDto.safeParse(undefined).success).toBe(false);
    expect(bankQuestionDto.safeParse({ ...bankQuestionInput(), options: null }).success).toBe(
      false,
    );
    expect(bankQuestionDto.safeParse({ ...bankQuestionInput(), id: 42 }).success).toBe(false);
    expect(bankQuestionDto.safeParse({ ...bankQuestionInput(), categoryId: null }).success).toBe(
      false,
    );
    expect(questionBankDto.safeParse(null).success).toBe(false);
    expect(questionBankDto.safeParse(undefined).success).toBe(false);
    expect(questionBankDto.safeParse({ ...validBank(), categories: null }).success).toBe(false);
    expect(questionBankDto.safeParse({ ...validBank(), questions: 'list' }).success).toBe(false);
    expect(questionBankDto.safeParse({ ...validBank(), totalQuestions: '1' }).success).toBe(false);
  });

  test('catalogImportDto rejects null chapters and a null top level', () => {
    expect(catalogImportDto.safeParse(null).success).toBe(false);
    expect(catalogImportDto.safeParse(undefined).success).toBe(false);
    expect(catalogImportDto.safeParse({ subjectId: SUBJECT_ID, chapters: null }).success).toBe(
      false,
    );
    expect(catalogImportDto.safeParse({ subjectId: SUBJECT_ID, chapters: 'list' }).success).toBe(
      false,
    );
    expect(catalogImportDto.safeParse({ subjectId: SUBJECT_ID, chapters: [null] }).success).toBe(
      false,
    );
  });
});

describe('questionCreateDto MCQ rules', () => {
  test('accepts a valid MCQ and fills concept, kind, and position defaults', () => {
    const parsed = questionCreateDto.parse(mcqInput());
    expect(parsed).toMatchObject({
      concept: '',
      questionKind: 'mcq',
      position: 0,
      correctOption: 1,
    });
  });

  test('rejects an MCQ without exactly four options', () => {
    expect(questionCreateDto.safeParse({ ...mcqInput(), options: ['1', '2', '3'] }).success).toBe(
      false,
    );
    const withoutOptions = mcqInput() as Partial<ReturnType<typeof mcqInput>>;
    delete withoutOptions.options;
    expect(questionCreateDto.safeParse(withoutOptions).success).toBe(false);
  });

  test('rejects an MCQ without a correct option', () => {
    expect(questionCreateDto.safeParse({ ...mcqInput(), correctOption: null }).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...mcqInput(), correctOption: 4 }).success).toBe(false);
  });

  test('rejects duplicate options after numeric normalization', () => {
    expect(
      questionCreateDto.safeParse({
        ...mcqInput(),
        options: ['5', '5.0', 'x', 'y'],
        correctOption: 0,
      }).success,
    ).toBe(false);
  });

  test('rejects duplicate options after case and whitespace folding', () => {
    expect(
      questionCreateDto.safeParse({
        ...mcqInput(),
        options: ['Five', ' five ', 'x', 'y'],
        correctOption: 0,
      }).success,
    ).toBe(false);
  });
});

describe('questionCreateDto short and long answer rules', () => {
  test('accepts a valid short answer question', () => {
    const parsed = questionCreateDto.parse({
      ...mcqInput(),
      questionKind: 'short_answer',
      options: undefined,
      correctOption: null,
      expectedAnswer: 'A force',
    });
    expect(parsed.questionKind).toBe('short_answer');
    expect(parsed.expectedAnswer).toBe('A force');
  });

  test('accepts a valid long answer question', () => {
    const parsed = questionCreateDto.parse({
      subjectId: SUBJECT_ID,
      chapterId: CHAPTER_ID,
      topicId: TOPIC_ID,
      prompt: 'Explain gravity in detail',
      difficulty: 'moderate',
      type: 'conceptual',
      questionKind: 'long_answer',
      correctOption: null,
      expectedAnswer: 'Gravity pulls masses together.',
    });
    expect(parsed.questionKind).toBe('long_answer');
  });

  test('rejects options and a correct option on a short answer question', () => {
    expect(
      questionCreateDto.safeParse({
        ...mcqInput(),
        questionKind: 'short_answer',
        expectedAnswer: 'A force',
      }).success,
    ).toBe(false);
    expect(
      questionCreateDto.safeParse({
        subjectId: SUBJECT_ID,
        chapterId: CHAPTER_ID,
        topicId: TOPIC_ID,
        prompt: 'Explain gravity briefly',
        difficulty: 'easy',
        type: 'direct',
        questionKind: 'short_answer',
        correctOption: 1,
        expectedAnswer: 'A force',
      }).success,
    ).toBe(false);
  });

  test('rejects a short answer question without a non-empty expected answer', () => {
    const base = {
      subjectId: SUBJECT_ID,
      chapterId: CHAPTER_ID,
      topicId: TOPIC_ID,
      prompt: 'Explain gravity briefly',
      difficulty: 'easy',
      type: 'direct',
      questionKind: 'short_answer',
      correctOption: null,
    };
    expect(questionCreateDto.safeParse(base).success).toBe(false);
    expect(questionCreateDto.safeParse({ ...base, expectedAnswer: '   ' }).success).toBe(false);
  });
});

describe('questionUpdateDto', () => {
  test('accepts a partial update with only a prompt', () => {
    const parsed = questionUpdateDto.parse({ prompt: 'New prompt here' });
    expect(parsed.prompt).toBe('New prompt here');
  });

  test('rejects an MCQ update that gives only two options', () => {
    expect(
      questionUpdateDto.safeParse({ questionKind: 'mcq', options: ['a', 'b'], correctOption: 0 })
        .success,
    ).toBe(false);
  });

  test('accepts a short answer update with an expected answer', () => {
    const parsed = questionUpdateDto.parse({
      questionKind: 'short_answer',
      expectedAnswer: 'Force',
    });
    expect(parsed.questionKind).toBe('short_answer');
  });
});

describe('importQuestionDto', () => {
  test('accepts a valid imported MCQ with difficulty and type defaults', () => {
    const parsed = importQuestionDto.parse({
      prompt: 'What is two plus two?',
      options: ['1', '2', '3', '4'],
      correctOption: 1,
    });
    expect(parsed).toMatchObject({
      difficulty: 'moderate',
      type: 'conceptual',
      questionKind: 'mcq',
    });
  });

  test('rejects a bare prompt because the default MCQ shape is incomplete', () => {
    expect(importQuestionDto.safeParse({ prompt: 'What is 2+2?' }).success).toBe(false);
  });
});

describe('question bulk and list DTOs', () => {
  test('questionBulkDto requires at least one question', () => {
    expect(questionBulkDto.safeParse({ questions: [] }).success).toBe(false);
    expect(questionBulkDto.parse({ questions: [mcqInput()] }).questions).toHaveLength(1);
  });

  test('questionListQueryDto defaults pagination and includeTotal', () => {
    expect(questionListQueryDto.parse({})).toMatchObject({
      limit: 1000,
      offset: 0,
      includeTotal: false,
    });
  });

  test('questionBulkDeleteQueryDto requires the DELETE confirmation and a filter', () => {
    expect(
      questionBulkDeleteQueryDto.parse({ subjectId: SUBJECT_ID, confirm: 'DELETE' }).confirm,
    ).toBe('DELETE');
    expect(questionBulkDeleteQueryDto.safeParse({ confirm: 'DELETE' }).success).toBe(false);
    expect(
      questionBulkDeleteQueryDto.safeParse({ subjectId: SUBJECT_ID, confirm: 'delete' }).success,
    ).toBe(false);
  });
});

describe('catalogImportDto', () => {
  test('accepts a subject id with one chapter and fills nested defaults', () => {
    const parsed = catalogImportDto.parse({
      subjectId: SUBJECT_ID,
      chapters: [{ title: 'Ch One' }],
    });
    expect(parsed.chapters[0]).toMatchObject({
      title: 'Ch One',
      description: '',
      position: 0,
      topics: [],
    });
  });

  test('rejects input with no subject id and no subject object', () => {
    expect(catalogImportDto.safeParse({ chapters: [{ title: 'Ch One' }] }).success).toBe(false);
  });

  test('rejects duplicate chapter titles after case and whitespace folding', () => {
    expect(
      catalogImportDto.safeParse({
        subjectId: SUBJECT_ID,
        chapters: [{ title: 'Ch One' }, { title: 'ch  one' }],
      }).success,
    ).toBe(false);
  });

  test('rejects duplicate topic titles inside one chapter', () => {
    expect(
      catalogImportDto.safeParse({
        subjectId: SUBJECT_ID,
        chapters: [
          {
            title: 'Ch One',
            topics: [{ title: 'Intro Topic' }, { title: 'intro  topic' }],
          },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('bankQuestionDto', () => {
  test('accepts a valid MCQ bank question and defaults the kind to mcq', () => {
    expect(bankQuestionDto.parse(bankQuestionInput()).questionKind).toBe('mcq');
  });

  test('rejects a bank question id that is not qNNN', () => {
    expect(bankQuestionDto.safeParse({ ...bankQuestionInput(), id: 'q1' }).success).toBe(false);
  });

  test('rejects an MCQ with three options', () => {
    expect(
      bankQuestionDto.safeParse({ ...bankQuestionInput(), options: ['a', 'b', 'c'] }).success,
    ).toBe(false);
  });

  test('rejects options on a short answer bank question', () => {
    expect(
      bankQuestionDto.safeParse({
        ...bankQuestionInput(),
        questionKind: 'short_answer',
        options: ['a'],
        correctOption: 0,
      }).success,
    ).toBe(false);
  });
});

describe('questionBankDto', () => {
  test('accepts a consistent one-question bank', () => {
    expect(questionBankDto.parse(validBank()).totalQuestions).toBe(1);
  });

  test('rejects category weights that do not sum to 100', () => {
    const bank = validBank();
    bank.categories[0] = { ...bank.categories[0], weightPercent: 90 };
    expect(questionBankDto.safeParse(bank).success).toBe(false);
  });

  test('rejects a totalQuestions value that does not match the question list', () => {
    const bank = validBank();
    bank.totalQuestions = 2;
    bank.categories[0] = { ...bank.categories[0], weightPercent: 100 };
    expect(questionBankDto.safeParse(bank).success).toBe(false);
  });

  test('rejects a question that points at an unknown category', () => {
    const bank = validBank();
    bank.questions[0] = { ...bank.questions[0], categoryId: 'other-cat' };
    expect(questionBankDto.safeParse(bank).success).toBe(false);
  });

  test('rejects duplicate question ids', () => {
    const bank = validBank();
    bank.totalQuestions = 2;
    bank.questions.push({ ...bank.questions[0], prompt: 'What is speed of a moving body?' });
    expect(questionBankDto.safeParse(bank).success).toBe(false);
  });
});

describe('blind tests: base objects', () => {
  test('questionBaseDto accepts a full MCQ shape and fills defaults', () => {
    const parsed = questionBaseDto.parse({ ...mcqInput(), options: ['1', '2', '3'] });
    expect(parsed).toMatchObject({ concept: '', questionKind: 'mcq', position: 0 });
    expect(parsed.options).toEqual(['1', '2', '3']);
  });

  test('questionBaseDto rejects a bare prompt and a null top level', () => {
    expect(questionBaseDto.safeParse({ prompt: 'What is 2+2?' }).success).toBe(false);
    expect(questionBaseDto.safeParse(null).success).toBe(false);
  });
});

describe('blind tests: bank category', () => {
  test('bankCategoryDto accepts a valid category', () => {
    const parsed = bankCategoryDto.parse({
      id: 'mech',
      name: 'Mechanics',
      description: 'Motion basics',
      weightPercent: 100,
      sortOrder: 0,
    });
    expect(parsed).toMatchObject({ id: 'mech', weightPercent: 100, sortOrder: 0 });
  });

  test('bankCategoryDto rejects a missing description, a weight over 100, and null', () => {
    expect(
      bankCategoryDto.safeParse({ id: 'mech', name: 'Mechanics', weightPercent: 100 }).success,
    ).toBe(false);
    expect(
      bankCategoryDto.safeParse({
        id: 'mech',
        name: 'Mechanics',
        description: 'd',
        weightPercent: 101,
        sortOrder: 0,
      }).success,
    ).toBe(false);
    expect(bankCategoryDto.safeParse(null).success).toBe(false);
  });
});
