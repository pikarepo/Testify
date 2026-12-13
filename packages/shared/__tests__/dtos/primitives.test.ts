import { describe, expect, test } from 'bun:test';
import {
  answerHintSchema,
  answerTextSchema,
  booleanQuerySchema,
  booleanSchema,
  categoryId80Schema,
  codeInputSchema,
  codeSchema,
  coerceIntSchema,
  conceptSchema,
  csvListSchema,
  dateSchema,
  dateTimeSchema,
  defaultBooleanQuerySchema,
  defaultConceptSchema,
  defaultDescriptionSchema,
  defaultLabelSchema,
  defaultLimit20Schema,
  defaultLongDescriptionSchema,
  defaultOffsetSchema,
  defaultPageSchema,
  defaultPaginationLimitSchema,
  defaultPositionSchema,
  defaultQuestionCountSchema,
  defaultTimeSpentSchema,
  defaultTrueBooleanSchema,
  defaultWeightSchema,
  descriptionSchema,
  expectedAnswerSchema,
  feedbackSchema,
  idSchema,
  labelSchema,
  longDescriptionSchema,
  maxUsesSchema,
  nameSchema,
  nullableDefaultOptionIndexSchema,
  nullableIdSchema,
  nullableOptionalDateSchema,
  nullableOptionalDateTimeSchema,
  nullableOptionalIdSchema,
  nullableOptionalMaxAttemptsSchema,
  nullableOptionalOptionIndexSchema,
  nullableOptionIndexSchema,
  optionalAnswerHintSchema,
  optionalAnswerTextSchema,
  optionalBooleanSchema,
  optionalCategoryIdsSchema,
  optionalCodeSchema,
  optionalCsvListSchema,
  optionalDateSchema,
  optionalDateTimeSchema,
  optionalDescriptionSchema,
  optionalExpectedAnswerSchema,
  optionalFeedbackSchema,
  optionalIdSchema,
  optionalLabelSchema,
  optionalNameSchema,
  optionalNullableCoerceIntSchema,
  optionalOptionsSchema,
  optionalPasswordSchema,
  optionalReasonSchema,
  optionalSearchSchema,
  optionalSlugSchema,
  optionalUrlInputSchema,
  optionIndexSchema,
  optionsSchema,
  passwordSchema,
  positionSchema,
  promptSchema,
  questionCountSchema,
  reasonSchema,
  roleSchema,
  searchSchema,
  slugSchema,
  stringIdSchema,
  timeSpentSchema,
  titleSchema,
  tokenSchema,
  urlInputSchema,
  weightSchema,
} from '../../dtos';

const VALID_ID = '00000000-0000-4000-8000-000000000001';

describe('id schemas', () => {
  test('idSchema accepts a UUID and rejects other strings', () => {
    expect(idSchema.parse(VALID_ID)).toBe(VALID_ID);
    expect(idSchema.safeParse('123').success).toBe(false);
    expect(idSchema.safeParse('').success).toBe(false);
    expect(idSchema.safeParse(42).success).toBe(false);
  });

  test('stringIdSchema accepts any non-empty string', () => {
    expect(stringIdSchema.parse('q1')).toBe('q1');
    expect(stringIdSchema.safeParse('').success).toBe(false);
  });
});

describe('text schemas', () => {
  test('nameSchema trims and enforces 2 to 120 characters after trimming', () => {
    expect(nameSchema.parse('  Ada Lovelace ')).toBe('Ada Lovelace');
    expect(nameSchema.safeParse(' A ').success).toBe(false);
    expect(nameSchema.safeParse('ab').success).toBe(true);
    expect(nameSchema.safeParse('x'.repeat(121)).success).toBe(false);
  });

  test('titleSchema trims and enforces 2 to 160 characters after trimming', () => {
    expect(titleSchema.parse('  My Title ')).toBe('My Title');
    expect(titleSchema.safeParse('x').success).toBe(false);
    expect(titleSchema.safeParse('x'.repeat(160)).success).toBe(true);
    expect(titleSchema.safeParse('x'.repeat(161)).success).toBe(false);
  });

  test('promptSchema rejects empty input and accepts short prompts', () => {
    expect(promptSchema.parse(' Why? ')).toBe('Why?');
    expect(promptSchema.safeParse('   ').success).toBe(false);
    expect(promptSchema.safeParse('x'.repeat(601)).success).toBe(false);
  });

  test('reasonSchema enforces 3 to 500 characters after trimming', () => {
    expect(reasonSchema.parse('  misuse ')).toBe('misuse');
    expect(reasonSchema.safeParse('ab').success).toBe(false);
    expect(reasonSchema.safeParse('abc').success).toBe(true);
  });

  test('tokenSchema rejects an empty token', () => {
    expect(tokenSchema.parse('abc')).toBe('abc');
    expect(tokenSchema.safeParse('').success).toBe(false);
  });
});

describe('slug and code schemas', () => {
  test('slugSchema accepts lowercase slugs and rejects spaces or uppercase', () => {
    expect(slugSchema.parse(' physics-101 ')).toBe('physics-101');
    expect(slugSchema.safeParse('Physics 101').success).toBe(false);
    expect(slugSchema.safeParse('a_b').success).toBe(false);
    expect(slugSchema.safeParse('a').success).toBe(false);
  });

  test('codeSchema accepts lowercase codes and rejects other text', () => {
    expect(codeSchema.parse('fall-26')).toBe('fall-26');
    expect(codeSchema.safeParse('FALL-26').success).toBe(false);
    expect(codeSchema.safeParse('has space').success).toBe(false);
  });

  test('codeInputSchema enforces 4 to 64 characters after trimming, without a charset rule', () => {
    expect(codeInputSchema.parse(' ABCD-1234 ')).toBe('ABCD-1234');
    expect(codeInputSchema.safeParse('abc').success).toBe(false);
    expect(codeInputSchema.safeParse('ab cd').success).toBe(true);
    expect(codeInputSchema.safeParse('x'.repeat(65)).success).toBe(false);
  });
});

describe('date schemas', () => {
  test('dateSchema accepts real Date values only', () => {
    const valid = new Date('2026-02-28T00:00:00.000Z');
    expect(dateSchema.parse(valid)).toBe(valid);
    expect(dateSchema.safeParse('2026-02-28').success).toBe(false);
    expect(dateSchema.safeParse(new Date(Number.NaN)).success).toBe(false);
    expect(dateSchema.safeParse(0).success).toBe(false);
    expect(dateSchema.safeParse(null).success).toBe(false);
  });

  test('dateTimeSchema requires a full ISO datetime', () => {
    expect(dateTimeSchema.parse('2026-01-01T10:00:00.000Z')).toBe('2026-01-01T10:00:00.000Z');
    expect(dateTimeSchema.safeParse('2026-01-01').success).toBe(false);
    expect(dateTimeSchema.safeParse('not-a-date').success).toBe(false);
  });
});

describe('booleanQuerySchema', () => {
  test('passes booleans through unchanged', () => {
    expect(booleanQuerySchema.parse(true)).toBe(true);
    expect(booleanQuerySchema.parse(false)).toBe(false);
  });

  test('maps truthy query strings to true, ignoring case and spaces', () => {
    for (const value of ['true', '1', 'yes', 'on', ' TRUE ', 'Yes']) {
      expect(booleanQuerySchema.parse(value)).toBe(true);
    }
  });

  test('maps falsy query strings and the empty string to false', () => {
    for (const value of ['false', '0', 'no', 'off', '']) {
      expect(booleanQuerySchema.parse(value)).toBe(false);
    }
  });

  test('rejects unknown strings and non-string, non-boolean values', () => {
    expect(booleanQuerySchema.safeParse('maybe').success).toBe(false);
    expect(booleanQuerySchema.safeParse(1).success).toBe(false);
    expect(booleanQuerySchema.safeParse(null).success).toBe(false);
  });

  test('defaultBooleanQuerySchema defaults missing input to false', () => {
    expect(defaultBooleanQuerySchema.parse(undefined)).toBe(false);
    expect(defaultBooleanQuerySchema.parse('yes')).toBe(true);
  });
});

describe('coerced numeric schemas', () => {
  test('coerceIntSchema converts numeric strings and rejects decimals and text', () => {
    expect(coerceIntSchema.parse('42')).toBe(42);
    expect(coerceIntSchema.parse(7)).toBe(7);
    expect(coerceIntSchema.safeParse('12.5').success).toBe(false);
    expect(coerceIntSchema.safeParse('abc').success).toBe(false);
  });

  test('positionSchema accepts 0 to 10000 and rejects values outside', () => {
    expect(positionSchema.parse('3')).toBe(3);
    expect(positionSchema.safeParse(-1).success).toBe(false);
    expect(positionSchema.safeParse(10_001).success).toBe(false);
  });

  test('weightSchema accepts decimals from 0 to 100', () => {
    expect(weightSchema.parse('50.5')).toBe(50.5);
    expect(weightSchema.parse(0)).toBe(0);
    expect(weightSchema.parse(100)).toBe(100);
    expect(weightSchema.safeParse(-1).success).toBe(false);
    expect(weightSchema.safeParse(100.1).success).toBe(false);
  });

  test('questionCountSchema accepts 1 to 200', () => {
    expect(questionCountSchema.parse('30')).toBe(30);
    expect(questionCountSchema.safeParse(0).success).toBe(false);
    expect(questionCountSchema.safeParse(201).success).toBe(false);
  });
});

describe('strict numeric schemas', () => {
  test('optionIndexSchema accepts integers 0 to 3 only', () => {
    expect(optionIndexSchema.parse(0)).toBe(0);
    expect(optionIndexSchema.parse(3)).toBe(3);
    expect(optionIndexSchema.safeParse(-1).success).toBe(false);
    expect(optionIndexSchema.safeParse(4).success).toBe(false);
    expect(optionIndexSchema.safeParse(1.5).success).toBe(false);
    expect(optionIndexSchema.safeParse('1').success).toBe(false);
  });

  test('nullableDefaultOptionIndexSchema defaults missing input to null', () => {
    expect(nullableDefaultOptionIndexSchema.parse(undefined)).toBeNull();
    expect(nullableDefaultOptionIndexSchema.parse(null)).toBeNull();
    expect(nullableDefaultOptionIndexSchema.parse(2)).toBe(2);
  });

  test('maxUsesSchema accepts integers 1 to 100000', () => {
    expect(maxUsesSchema.parse(1)).toBe(1);
    expect(maxUsesSchema.parse(100_000)).toBe(100_000);
    expect(maxUsesSchema.safeParse(0).success).toBe(false);
  });

  test('timeSpentSchema accepts 0 to 86400 and does not coerce strings', () => {
    expect(timeSpentSchema.parse(0)).toBe(0);
    expect(timeSpentSchema.parse(86_400)).toBe(86_400);
    expect(timeSpentSchema.safeParse(86_401).success).toBe(false);
    expect(timeSpentSchema.safeParse('10').success).toBe(false);
  });
});

describe('optionsSchema', () => {
  test('accepts an empty list and trims each option', () => {
    expect(optionsSchema.parse([])).toEqual([]);
    expect(optionsSchema.parse([' a ', 'b'])).toEqual(['a', 'b']);
  });

  test('rejects blank options and more than four options', () => {
    expect(optionsSchema.safeParse(['']).success).toBe(false);
    expect(optionsSchema.safeParse([' ']).success).toBe(false);
    expect(optionsSchema.safeParse(['a', 'b', 'c', 'd', 'e']).success).toBe(false);
  });
});

describe('wrong type input for every primitive schema', () => {
  const wrongValues: unknown[] = [null, undefined, 42, true, {}, [], Number.NaN];

  test('idSchema, nameSchema, slugSchema, codeSchema and titleSchema reject all wrong types', () => {
    for (const schema of [idSchema, nameSchema, slugSchema, codeSchema, titleSchema]) {
      for (const value of wrongValues) {
        expect(schema.safeParse(value).success).toBe(false);
      }
    }
  });

  test('dateSchema and dateTimeSchema reject all wrong types', () => {
    for (const schema of [dateSchema, dateTimeSchema]) {
      for (const value of wrongValues) {
        expect(schema.safeParse(value).success).toBe(false);
      }
    }
    expect(dateSchema.safeParse(new Date(Number.POSITIVE_INFINITY)).success).toBe(false);
    expect(dateTimeSchema.safeParse('2026-01-01T99:99:99.000Z').success).toBe(false);
  });

  test('optionIndexSchema rejects null, undefined and wrong types', () => {
    for (const value of wrongValues) {
      expect(optionIndexSchema.safeParse(value).success).toBe(false);
    }
    expect(optionIndexSchema.safeParse(Number.NaN).success).toBe(false);
    expect(optionIndexSchema.safeParse(Number.POSITIVE_INFINITY).success).toBe(false);
  });

  test('coerced schemas convert null and booleans by JavaScript rules', () => {
    expect(coerceIntSchema.parse(null)).toBe(0);
    expect(coerceIntSchema.parse(true)).toBe(1);
    expect(coerceIntSchema.parse(false)).toBe(0);
    expect(positionSchema.parse(null)).toBe(0);
    expect(weightSchema.parse(null)).toBe(0);
    expect(coerceIntSchema.safeParse(undefined).success).toBe(false);
    expect(coerceIntSchema.safeParse({}).success).toBe(false);
    expect(coerceIntSchema.safeParse(Number.NaN).success).toBe(false);
  });

  test('booleanQuerySchema maps booleans and rejects numbers, objects and null', () => {
    expect(booleanQuerySchema.parse(true)).toBe(true);
    expect(booleanQuerySchema.parse(false)).toBe(false);
    expect(booleanQuerySchema.safeParse(null).success).toBe(false);
    expect(booleanQuerySchema.safeParse(undefined).success).toBe(false);
    expect(booleanQuerySchema.safeParse({}).success).toBe(false);
    expect(booleanQuerySchema.safeParse([]).success).toBe(false);
  });

  test('string schemas reject non-strings and numbers reject non-numbers', () => {
    for (const value of wrongValues) {
      expect(promptSchema.safeParse(value).success).toBe(false);
      expect(tokenSchema.safeParse(value).success).toBe(false);
    }
    expect(maxUsesSchema.safeParse('10').success).toBe(false);
    expect(timeSpentSchema.safeParse(null).success).toBe(false);
  });
});

describe('roleSchema', () => {
  test('accepts only student and admin', () => {
    expect(roleSchema.parse('student')).toBe('student');
    expect(roleSchema.parse('admin')).toBe('admin');
    expect(roleSchema.safeParse('teacher').success).toBe(false);
    expect(roleSchema.safeParse('Admin').success).toBe(false);
  });
});

describe('trimmed text schemas: description, long description, search, label, concept, feedback', () => {
  test('descriptionSchema trims and allows empty text up to 500 chars', () => {
    expect(descriptionSchema.parse('  hello world ')).toBe('hello world');
    expect(descriptionSchema.parse('')).toBe('');
    expect(descriptionSchema.safeParse('x'.repeat(501)).success).toBe(false);
    expect(descriptionSchema.safeParse('x'.repeat(500)).success).toBe(true);
  });

  test('longDescriptionSchema allows empty text up to 4000 chars', () => {
    expect(longDescriptionSchema.parse('  body text ')).toBe('body text');
    expect(longDescriptionSchema.parse('')).toBe('');
    expect(longDescriptionSchema.safeParse('x'.repeat(4001)).success).toBe(false);
  });

  test('searchSchema allows empty text up to 100 chars and trims', () => {
    expect(searchSchema.parse('  ada lovelace ')).toBe('ada lovelace');
    expect(searchSchema.parse('')).toBe('');
    expect(searchSchema.safeParse('x'.repeat(101)).success).toBe(false);
  });

  test('labelSchema allows empty text up to 100 chars and trims', () => {
    expect(labelSchema.parse('  Exam ')).toBe('Exam');
    expect(labelSchema.parse('')).toBe('');
    expect(labelSchema.safeParse('x'.repeat(101)).success).toBe(false);
  });

  test('conceptSchema allows empty text up to 120 chars and trims', () => {
    expect(conceptSchema.parse('  voltage definition ')).toBe('voltage definition');
    expect(conceptSchema.parse('')).toBe('');
    expect(conceptSchema.safeParse('x'.repeat(121)).success).toBe(false);
  });

  test('feedbackSchema allows empty text up to 500 chars and trims', () => {
    expect(feedbackSchema.parse('  Good work ')).toBe('Good work');
    expect(feedbackSchema.parse('')).toBe('');
    expect(feedbackSchema.safeParse('x'.repeat(501)).success).toBe(false);
  });
});

describe('answer text schemas', () => {
  test('answerTextSchema trims and allows up to 4000 chars', () => {
    expect(answerTextSchema.parse('  because gravity ')).toBe('because gravity');
    expect(answerTextSchema.parse('')).toBe('');
    expect(answerTextSchema.safeParse('x'.repeat(4001)).success).toBe(false);
  });

  test('answerHintSchema trims and allows up to 500 chars', () => {
    expect(answerHintSchema.parse('  think of SI unit ')).toBe('think of SI unit');
    expect(answerHintSchema.parse('')).toBe('');
    expect(answerHintSchema.safeParse('x'.repeat(501)).success).toBe(false);
  });

  test('expectedAnswerSchema trims and allows up to 2000 chars', () => {
    expect(expectedAnswerSchema.parse('  Joule ')).toBe('Joule');
    expect(expectedAnswerSchema.parse('')).toBe('');
    expect(expectedAnswerSchema.safeParse('x'.repeat(2001)).success).toBe(false);
  });

  test('optionalAnswerTextSchema, optionalAnswerHintSchema, optionalExpectedAnswerSchema accept null and undefined', () => {
    for (const schema of [
      optionalAnswerTextSchema,
      optionalAnswerHintSchema,
      optionalExpectedAnswerSchema,
    ]) {
      expect(schema.parse(null)).toBeNull();
      expect(schema.parse(undefined)).toBeUndefined();
      expect(schema.safeParse(42).success).toBe(false);
    }
  });
});

describe('password, URL, and CSV text schemas', () => {
  test('passwordSchema trims and allows up to 200 chars', () => {
    expect(passwordSchema.parse('  secret-word ')).toBe('secret-word');
    expect(passwordSchema.parse('')).toBe('');
    expect(passwordSchema.safeParse('x'.repeat(201)).success).toBe(false);
  });

  test('optionalPasswordSchema accepts null and undefined', () => {
    expect(optionalPasswordSchema.parse(null)).toBeNull();
    expect(optionalPasswordSchema.parse(undefined)).toBeUndefined();
    expect(optionalPasswordSchema.parse(' abc ')).toBe('abc');
    expect(optionalPasswordSchema.safeParse(42).success).toBe(false);
  });

  test('urlInputSchema trims and allows up to 2000 chars, with no URL format check', () => {
    expect(urlInputSchema.parse('  https://example.com/a.pdf ')).toBe('https://example.com/a.pdf');
    expect(urlInputSchema.parse('not a url at all')).toBe('not a url at all');
    expect(urlInputSchema.safeParse('x'.repeat(2001)).success).toBe(false);
  });

  test('optionalUrlInputSchema accepts undefined but not null', () => {
    expect(optionalUrlInputSchema.parse(undefined)).toBeUndefined();
    expect(optionalUrlInputSchema.safeParse(null).success).toBe(false);
  });

  test('csvListSchema does not trim and allows up to 500 chars', () => {
    expect(csvListSchema.parse(' a,b ')).toBe(' a,b ');
    expect(csvListSchema.parse('')).toBe('');
    expect(csvListSchema.safeParse('x'.repeat(501)).success).toBe(false);
  });

  test('optionalCsvListSchema accepts undefined but not null', () => {
    expect(optionalCsvListSchema.parse(undefined)).toBeUndefined();
    expect(optionalCsvListSchema.parse('a,b')).toBe('a,b');
    expect(optionalCsvListSchema.safeParse(null).success).toBe(false);
  });
});

describe('boolean schemas', () => {
  test('booleanSchema accepts only true and false', () => {
    expect(booleanSchema.parse(true)).toBe(true);
    expect(booleanSchema.parse(false)).toBe(false);
    for (const value of [null, undefined, 0, 1, 'true', '', {}, []] as const) {
      expect(booleanSchema.safeParse(value).success).toBe(false);
    }
  });

  test('optionalBooleanSchema accepts undefined but not null', () => {
    expect(optionalBooleanSchema.parse(undefined)).toBeUndefined();
    expect(optionalBooleanSchema.parse(true)).toBe(true);
    expect(optionalBooleanSchema.safeParse(null).success).toBe(false);
  });

  test('defaultTrueBooleanSchema defaults missing input to true', () => {
    expect(defaultTrueBooleanSchema.parse(undefined)).toBe(true);
    expect(defaultTrueBooleanSchema.parse(false)).toBe(false);
    expect(defaultTrueBooleanSchema.safeParse(null).success).toBe(false);
  });
});

describe('default string schemas', () => {
  test('defaultDescriptionSchema, defaultLongDescriptionSchema, defaultLabelSchema, defaultConceptSchema default missing input to empty string', () => {
    expect(defaultDescriptionSchema.parse(undefined)).toBe('');
    expect(defaultLongDescriptionSchema.parse(undefined)).toBe('');
    expect(defaultLabelSchema.parse(undefined)).toBe('');
    expect(defaultConceptSchema.parse(undefined)).toBe('');
  });

  test('default string schemas trim given text and reject null and wrong types', () => {
    for (const schema of [
      defaultDescriptionSchema,
      defaultLongDescriptionSchema,
      defaultLabelSchema,
      defaultConceptSchema,
    ]) {
      expect(schema.parse('  x ')).toBe('x');
      expect(schema.safeParse(null).success).toBe(false);
      expect(schema.safeParse(42).success).toBe(false);
    }
  });
});

describe('optional and nullable basic schemas', () => {
  test('optional schemas accept undefined', () => {
    const date = new Date('2026-09-01T00:00:00.000Z');
    expect(optionalIdSchema.parse(undefined)).toBeUndefined();
    expect(optionalIdSchema.parse(VALID_ID)).toBe(VALID_ID);
    expect(optionalDateSchema.parse(undefined)).toBeUndefined();
    expect(optionalDateSchema.parse(date)).toBe(date);
    expect(optionalDateTimeSchema.parse(undefined)).toBeUndefined();
    expect(optionalDateTimeSchema.parse('2026-01-01T10:00:00.000Z')).toBe(
      '2026-01-01T10:00:00.000Z',
    );
    expect(optionalCodeSchema.parse(undefined)).toBeUndefined();
    expect(optionalCodeSchema.parse('fall-26')).toBe('fall-26');
    expect(optionalNameSchema.parse(undefined)).toBeUndefined();
    expect(optionalNameSchema.parse(' Ada ')).toBe('Ada');
    expect(optionalSlugSchema.parse(undefined)).toBeUndefined();
    expect(optionalSlugSchema.parse('physics-101')).toBe('physics-101');
    expect(optionalDescriptionSchema.parse(undefined)).toBeUndefined();
    expect(optionalDescriptionSchema.parse('')).toBe('');
    expect(optionalReasonSchema.parse(undefined)).toBeUndefined();
    expect(optionalReasonSchema.parse('misuse')).toBe('misuse');
    expect(optionalSearchSchema.parse(undefined)).toBeUndefined();
    expect(optionalSearchSchema.parse('ada')).toBe('ada');
    expect(optionalLabelSchema.parse(undefined)).toBeUndefined();
    expect(optionalLabelSchema.parse('Exam')).toBe('Exam');
    expect(optionalFeedbackSchema.parse(undefined)).toBeUndefined();
    expect(optionalFeedbackSchema.parse('Good')).toBe('Good');
  });

  test('optional schemas reject null', () => {
    const schemas = [
      optionalIdSchema,
      optionalDateSchema,
      optionalDateTimeSchema,
      optionalCodeSchema,
      optionalNameSchema,
      optionalSlugSchema,
      optionalDescriptionSchema,
      optionalReasonSchema,
      optionalSearchSchema,
      optionalLabelSchema,
      optionalFeedbackSchema,
      optionalUrlInputSchema,
      optionalCsvListSchema,
    ];
    for (const schema of schemas) {
      expect(schema.safeParse(null).success).toBe(false);
    }
  });

  test('nullable schemas accept null', () => {
    expect(nullableIdSchema.parse(null)).toBeNull();
    expect(nullableIdSchema.parse(VALID_ID)).toBe(VALID_ID);
    expect(nullableOptionalIdSchema.parse(null)).toBeNull();
    expect(nullableOptionalIdSchema.parse(undefined)).toBeUndefined();
    expect(nullableOptionalDateSchema.parse(null)).toBeNull();
    expect(nullableOptionalDateSchema.parse(undefined)).toBeUndefined();
    expect(nullableOptionalDateTimeSchema.parse(null)).toBeNull();
    expect(nullableOptionalDateTimeSchema.parse(undefined)).toBeUndefined();
    expect(nullableOptionalMaxAttemptsSchema.parse(null)).toBeNull();
    expect(nullableOptionalMaxAttemptsSchema.parse(undefined)).toBeUndefined();
  });

  test('nullableOptionalMaxAttemptsSchema accepts 1 to a large count and rejects 0', () => {
    expect(nullableOptionalMaxAttemptsSchema.parse(1)).toBe(1);
    expect(nullableOptionalMaxAttemptsSchema.safeParse(0).success).toBe(false);
    expect(nullableOptionalMaxAttemptsSchema.parse('5')).toBe(5);
  });

  test('nullable and nullable-optional option index schemas accept null', () => {
    expect(nullableOptionIndexSchema.parse(null)).toBeNull();
    expect(nullableOptionIndexSchema.parse(2)).toBe(2);
    expect(nullableOptionIndexSchema.safeParse(undefined).success).toBe(false);
    expect(nullableOptionalOptionIndexSchema.parse(null)).toBeNull();
    expect(nullableOptionalOptionIndexSchema.parse(undefined)).toBeUndefined();
    expect(nullableOptionalOptionIndexSchema.parse(3)).toBe(3);
  });

  test('optionalNullableCoerceIntSchema accepts null, undefined, and numeric strings', () => {
    expect(optionalNullableCoerceIntSchema.parse(null)).toBeNull();
    expect(optionalNullableCoerceIntSchema.parse(undefined)).toBeUndefined();
    expect(optionalNullableCoerceIntSchema.parse('42')).toBe(42);
    expect(optionalNullableCoerceIntSchema.parse('')).toBe(0);
    expect(optionalNullableCoerceIntSchema.safeParse({}).success).toBe(false);
  });

  test('optionalOptionsSchema accepts undefined and a list of trimmed options', () => {
    expect(optionalOptionsSchema.parse(undefined)).toBeUndefined();
    expect(optionalOptionsSchema.parse([' a ', 'b'])).toEqual(['a', 'b']);
    expect(optionalOptionsSchema.safeParse(null).success).toBe(false);
    expect(optionalOptionsSchema.safeParse(['']).success).toBe(false);
  });
});

describe('category id schemas', () => {
  test('categoryId80Schema accepts 1 to 80 chars and does not trim', () => {
    expect(categoryId80Schema.parse('mech')).toBe('mech');
    expect(categoryId80Schema.parse(' x ')).toBe(' x ');
    expect(categoryId80Schema.parse('x'.repeat(80))).toBe('x'.repeat(80));
    expect(categoryId80Schema.safeParse('').success).toBe(false);
    expect(categoryId80Schema.safeParse('x'.repeat(81)).success).toBe(false);
    expect(categoryId80Schema.safeParse(null).success).toBe(false);
  });

  test('optionalCategoryIdsSchema accepts undefined and a list of category ids', () => {
    expect(optionalCategoryIdsSchema.parse(undefined)).toBeUndefined();
    expect(optionalCategoryIdsSchema.parse([])).toEqual([]);
    expect(optionalCategoryIdsSchema.parse(['mech', 'optics'])).toEqual(['mech', 'optics']);
    expect(optionalCategoryIdsSchema.safeParse(null).success).toBe(false);
    expect(optionalCategoryIdsSchema.safeParse(['']).success).toBe(false);
    expect(
      optionalCategoryIdsSchema.safeParse(Array.from({ length: 31 }, (_, i) => `c${i}`)).success,
    ).toBe(false);
  });
});

describe('default numeric basic schemas', () => {
  test('defaultPositionSchema and defaultWeightSchema default missing input to 0 and coerce null to 0', () => {
    expect(defaultPositionSchema.parse(undefined)).toBe(0);
    expect(defaultPositionSchema.parse(null)).toBe(0);
    expect(defaultPositionSchema.parse('3')).toBe(3);
    expect(defaultWeightSchema.parse(undefined)).toBe(0);
    expect(defaultWeightSchema.parse(null)).toBe(0);
    expect(defaultWeightSchema.parse('50.5')).toBe(50.5);
    expect(defaultPositionSchema.safeParse({}).success).toBe(false);
    expect(defaultWeightSchema.safeParse(101).success).toBe(false);
  });

  test('defaultTimeSpentSchema defaults missing input to 0 and rejects null', () => {
    expect(defaultTimeSpentSchema.parse(undefined)).toBe(0);
    expect(defaultTimeSpentSchema.parse(120)).toBe(120);
    expect(defaultTimeSpentSchema.safeParse(null).success).toBe(false);
    expect(defaultTimeSpentSchema.safeParse('10').success).toBe(false);
  });

  test('defaultPageSchema defaults to 1 and defaultLimit20Schema defaults to 20', () => {
    expect(defaultPageSchema.parse(undefined)).toBe(1);
    expect(defaultPageSchema.parse('2')).toBe(2);
    expect(defaultPageSchema.safeParse(0).success).toBe(false);
    expect(defaultPageSchema.safeParse(null).success).toBe(false);
    expect(defaultLimit20Schema.parse(undefined)).toBe(20);
    expect(defaultLimit20Schema.parse(10)).toBe(10);
    expect(defaultLimit20Schema.safeParse(null).success).toBe(false);
  });

  test('defaultOffsetSchema defaults missing input to 0 and coerces null to 0', () => {
    expect(defaultOffsetSchema.parse(undefined)).toBe(0);
    expect(defaultOffsetSchema.parse(null)).toBe(0);
    expect(defaultOffsetSchema.parse('5')).toBe(5);
    expect(defaultOffsetSchema.safeParse(-1).success).toBe(false);
  });

  test('defaultPaginationLimitSchema defaults to 1000 and defaultQuestionCountSchema defaults to 30', () => {
    expect(defaultPaginationLimitSchema.parse(undefined)).toBe(1000);
    expect(defaultPaginationLimitSchema.parse(10)).toBe(10);
    expect(defaultPaginationLimitSchema.safeParse(0).success).toBe(false);
    expect(defaultQuestionCountSchema.parse(undefined)).toBe(30);
    expect(defaultQuestionCountSchema.parse('10')).toBe(10);
    expect(defaultQuestionCountSchema.safeParse(0).success).toBe(false);
    expect(defaultQuestionCountSchema.safeParse(null).success).toBe(false);
  });
});

describe('wrong type input for the new basic schemas', () => {
  test('trimmed text schemas reject null, undefined, numbers, booleans, objects and arrays', () => {
    const schemas = [
      descriptionSchema,
      longDescriptionSchema,
      searchSchema,
      labelSchema,
      conceptSchema,
      feedbackSchema,
      answerTextSchema,
      answerHintSchema,
      expectedAnswerSchema,
      passwordSchema,
      urlInputSchema,
      csvListSchema,
    ];
    const wrongValues: unknown[] = [null, undefined, 42, true, {}, []];
    for (const schema of schemas) {
      for (const value of wrongValues) {
        expect(schema.safeParse(value).success).toBe(false);
      }
    }
  });

  test('nullable schemas reject wrong types other than null', () => {
    expect(nullableIdSchema.safeParse(42).success).toBe(false);
    expect(nullableOptionalDateSchema.safeParse('2026-09-01').success).toBe(false);
    expect(nullableOptionalDateTimeSchema.safeParse('2026-01-01').success).toBe(false);
    expect(nullableOptionIndexSchema.safeParse('1').success).toBe(false);
    expect(nullableOptionalMaxAttemptsSchema.parse('5')).toBe(5);
  });
});
