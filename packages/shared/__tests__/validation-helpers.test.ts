import { describe, expect, test } from 'bun:test';
import {
  findDuplicateIndexes,
  findInvalidIndexes,
  hasAtLeastOneField,
  requireAllOrNone,
  requireAtLeastOne,
  requireExistingReference,
  requireOneOfGroups,
  uniqueArray,
  uniqueArrayBy,
  uniqueArrayByCompositeKey,
  uniqueArrayByKey,
  uniqueCsvList,
  uniqueStrings,
  uniqueStringsNormalized,
  validateArrayDependencies,
  validateArrayItems,
  validateArrayLimits,
  validateArrayReferences,
  validateCode,
  validateConditionalFields,
  validateCrossFields,
  validateDateRange,
  validateFutureDate,
  validateMinMax,
  validateMutuallyExclusive,
  validateNestedUniqueness,
  validateNonEmptyString,
  validateOrderedNumbers,
  validateParentChildRelationship,
  validatePastDate,
  validatePercentageTotal,
  validatePositiveNumber,
  validateReferenceOwnership,
  validateRequiredDependencies,
  validateSlug,
  validateStringLength,
  validateUniqueReferences,
  validateWeightTotal,
} from '../lib/validations';
import { semesterCreateDto, semesterUpdateDto } from '../request-dtos/catalog/semester.dto';

const SEMESTER = { code: 'fall-26', name: 'Fall 2026' };
const START = new Date('2026-01-01T00:00:00.000Z');
const END = new Date('2026-09-01T00:00:00.000Z');

describe('core helpers', () => {
  test('requireAtLeastOne needs at least one provided field', () => {
    expect(requireAtLeastOne({ a: 1 }, ['a', 'b'])).toBe(true);
    expect(requireAtLeastOne({}, ['a', 'b'])).toBe(false);
    expect(requireAtLeastOne({ a: null }, ['a'])).toBe(true);
    expect(requireAtLeastOne({ a: undefined }, ['a'])).toBe(false);
    expect(hasAtLeastOneField({})).toBe(false);
    expect(hasAtLeastOneField({ a: null })).toBe(true);
    expect(hasAtLeastOneField({ a: undefined })).toBe(false);
  });

  test('requireAllOrNone accepts all provided or all missing only', () => {
    expect(requireAllOrNone({ a: 1, b: 2 }, ['a', 'b'])).toBe(true);
    expect(requireAllOrNone({}, ['a', 'b'])).toBe(true);
    expect(requireAllOrNone({ a: 1 }, ['a', 'b'])).toBe(false);
  });

  test('requireOneOfGroups accepts id or code plus name', () => {
    const groups = [['id'], ['code', 'name']] as const;
    expect(requireOneOfGroups({ id: 'x' }, groups)).toBe(true);
    expect(requireOneOfGroups({ code: 'c', name: 'n' }, groups)).toBe(true);
    expect(requireOneOfGroups({ code: 'c' }, groups)).toBe(false);
    expect(requireOneOfGroups({}, groups)).toBe(false);
  });

  test('validateConditionalFields requires fields only when the condition holds', () => {
    expect(
      validateConditionalFields(
        { kind: 'mcq' },
        { whenField: 'kind', whenValue: 'mcq', requires: ['options'] },
      ),
    ).toBe(false);
    expect(
      validateConditionalFields(
        { kind: 'mcq', options: [1] },
        { whenField: 'kind', whenValue: 'mcq', requires: ['options'] },
      ),
    ).toBe(true);
    expect(
      validateConditionalFields(
        { kind: 'text' },
        { whenField: 'kind', whenValue: 'mcq', requires: ['options'] },
      ),
    ).toBe(true);
  });

  test('validateCrossFields and validateMinMax check object rules', () => {
    expect(validateCrossFields({ a: 2 }, [{ check: (input) => input.a > 1 }])).toBe(true);
    expect(validateCrossFields({ a: 0 }, [{ check: (input) => input.a > 1 }])).toBe(false);
    expect(validateMinMax(1, 5)).toBe(true);
    expect(validateMinMax(5, 1)).toBe(false);
    expect(validateMinMax('1', 5)).toBe(false);
  });
});

describe('string helpers', () => {
  test('validateNonEmptyString and validateStringLength trim before they check', () => {
    expect(validateNonEmptyString(' x ')).toBe(true);
    expect(validateNonEmptyString('  ')).toBe(false);
    expect(validateNonEmptyString(1)).toBe(false);
    expect(validateStringLength(' ab ', 2, 3)).toBe(true);
    expect(validateStringLength('a', 2, 3)).toBe(false);
    expect(validateStringLength('abcd', 2, 3)).toBe(false);
  });

  test('validateSlug and validateCode accept the DTO pattern', () => {
    expect(validateSlug('physics-101')).toBe(true);
    expect(validateSlug('Physics 101')).toBe(false);
    expect(validateCode('fall-26')).toBe(true);
    expect(validateCode('FALL')).toBe(false);
    expect(validateCode('a'.repeat(41))).toBe(false);
  });

  test('uniqueStrings and uniqueStringsNormalized find duplicates', () => {
    expect(uniqueStrings(['a', 'b'])).toBe(true);
    expect(uniqueStrings(['a', 'a'])).toBe(false);
    expect(uniqueStringsNormalized(['Hello  World', 'hello world'])).toBe(false);
    expect(uniqueStringsNormalized(['a', 'b'])).toBe(true);
    expect(uniqueCsvList(undefined)).toBe(true);
    expect(uniqueCsvList('a,b')).toBe(true);
    expect(uniqueCsvList('a, A ')).toBe(false);
    expect(uniqueCsvList('a,a')).toBe(false);
    expect(uniqueCsvList('')).toBe(true);
  });
});

describe('array helpers', () => {
  test('uniqueArray, uniqueArrayBy and key variants find duplicates', () => {
    expect(uniqueArray([1, 2])).toBe(true);
    expect(uniqueArray([1, 1])).toBe(false);
    expect(uniqueArrayBy([{ id: 'a' }, { id: 'b' }], (item) => item.id)).toBe(true);
    expect(
      uniqueArrayByKey(
        [
          { a: 1, b: 2 },
          { a: 1, b: 3 },
        ],
        ['a', 'b'],
      ),
    ).toBe(true);
    expect(
      uniqueArrayByKey(
        [
          { a: 1, b: 2 },
          { a: 1, b: 2 },
        ],
        ['a', 'b'],
      ),
    ).toBe(false);
    expect(uniqueArrayByCompositeKey([{ a: 1 }, { a: 1 }], ['a'])).toBe(false);
  });

  test('validateArrayItems, limits, nested uniqueness and references', () => {
    expect(validateArrayItems([1, 2], (item) => item > 0)).toBe(true);
    expect(validateArrayLimits([1], { min: 1, max: 2 })).toBe(true);
    expect(validateArrayLimits([1, 2, 3], { max: 2 })).toBe(false);
    expect(validateNestedUniqueness([[1, 2], [3]])).toBe(true);
    expect(validateNestedUniqueness([[1, 1]])).toBe(false);
    expect(validateArrayReferences(['a'], ['a', 'b'])).toBe(true);
    expect(validateArrayReferences(['x'], ['a', 'b'])).toBe(false);
    expect(findDuplicateIndexes(['a', 'b', 'a', 'a'])).toEqual([2, 3]);
    expect(findDuplicateIndexes([{ id: 1 }, { id: 2 }, { id: 1 }], (x) => x.id)).toEqual([2]);
    expect(findInvalidIndexes([1, 2, 3], (n) => n > 1)).toEqual([0]);
    expect(validateArrayDependencies([{ parentId: 'p' }], (item) => item.parentId === 'p')).toBe(
      true,
    );
  });
});

describe('relationship helpers', () => {
  test('references must exist and be unique', () => {
    expect(requireExistingReference('a', ['a', 'b'])).toBe(true);
    expect(requireExistingReference('x', ['a', 'b'])).toBe(false);
    expect(requireExistingReference(undefined, ['a'])).toBe(false);
    expect(validateUniqueReferences(['a', 'b'])).toBe(true);
    expect(validateUniqueReferences(['a', 'a'])).toBe(false);
  });

  test('ownership and parent-child checks compare parent ids', () => {
    expect(validateReferenceOwnership({ classId: 'c1' }, 'classId', 'c1')).toBe(true);
    expect(validateReferenceOwnership({ classId: 'c2' }, 'classId', 'c1')).toBe(false);
    expect(validateParentChildRelationship({ parentId: 'p1' }, { id: 'p1' })).toBe(true);
    expect(validateParentChildRelationship({ parentId: 'p2' }, { id: 'p1' })).toBe(false);
    expect(
      validateParentChildRelationship(
        { chapterId: 'ch1' },
        { id: 'ch1' },
        { foreignKey: 'chapterId' },
      ),
    ).toBe(true);
  });

  test('mutually exclusive fields and required dependencies', () => {
    expect(validateMutuallyExclusive({ a: 1 }, ['a', 'b'])).toBe(true);
    expect(validateMutuallyExclusive({ a: 1, b: 2 }, ['a', 'b'])).toBe(false);
    expect(validateRequiredDependencies({ code: 'c', name: 'n' }, { code: ['name'] })).toBe(true);
    expect(validateRequiredDependencies({ code: 'c' }, { code: ['name'] })).toBe(false);
    expect(validateRequiredDependencies({}, { code: ['name'] })).toBe(true);
  });
});

describe('date and numeric helpers', () => {
  test('validateDateRange needs start before end, equal only when allowed', () => {
    expect(validateDateRange('2026-01-01', '2026-02-01')).toBe(true);
    expect(validateDateRange('2026-02-01', '2026-01-01')).toBe(false);
    expect(validateDateRange('2026-01-01', '2026-01-01')).toBe(false);
    expect(validateDateRange('2026-01-01', '2026-01-01', { allowEqual: true })).toBe(true);
    expect(validateDateRange(undefined, '2026-01-01')).toBe(true);
    expect(validateDateRange('bad', '2026-01-01')).toBe(false);
  });

  test('future and past date checks use the given now value', () => {
    const now = '2026-06-01T00:00:00.000Z';
    expect(validateFutureDate('2026-07-01T00:00:00.000Z', now)).toBe(true);
    expect(validateFutureDate('2026-01-01T00:00:00.000Z', now)).toBe(false);
    expect(validatePastDate('2026-01-01T00:00:00.000Z', now)).toBe(true);
    expect(validatePastDate('2026-07-01T00:00:00.000Z', now)).toBe(false);
  });

  test('positive, percentage, weight and ordered number checks', () => {
    expect(validatePositiveNumber(1)).toBe(true);
    expect(validatePositiveNumber(0)).toBe(false);
    expect(validatePercentageTotal([40, 60])).toBe(true);
    expect(validatePercentageTotal([40, 50])).toBe(false);
    expect(validateWeightTotal([25, 25, 50])).toBe(true);
    expect(validateOrderedNumbers([1, 2, 2])).toBe(true);
    expect(validateOrderedNumbers([1, 2, 2], { strict: true })).toBe(false);
    expect(validateOrderedNumbers([3, 2, 1], { descending: true })).toBe(true);
    expect(validateOrderedNumbers([1, 3, 2])).toBe(false);
  });
});

describe('semester date DTO rule', () => {
  test('helpers reject null and undefined input without throwing', () => {
    expect(requireAtLeastOne(null, ['a'])).toBe(false);
    expect(requireAtLeastOne(undefined, ['a'])).toBe(false);
    expect(hasAtLeastOneField(null)).toBe(false);
    expect(hasAtLeastOneField(undefined)).toBe(false);
    expect(requireAllOrNone(null, ['a'])).toBe(true);
    expect(requireAllOrNone(undefined, ['a'])).toBe(true);
    expect(requireOneOfGroups(null, [['a']])).toBe(false);
    expect(validateMutuallyExclusive(null, ['a'])).toBe(false);
    expect(validateRequiredDependencies(null, { a: ['b'] })).toBe(false);
    expect(validateConditionalFields(null, { whenField: 'kind', requires: ['options'] })).toBe(
      false,
    );
    expect(validateCrossFields(null, [{ check: () => true }])).toBe(false);
  });

  test('array helpers reject null, undefined and non-array input', () => {
    expect(uniqueArray(null)).toBe(false);
    expect(uniqueArray(undefined)).toBe(false);
    expect(uniqueArrayBy(null, (x) => x)).toBe(false);
    expect(uniqueArrayByKey(null, ['id'])).toBe(false);
    expect(uniqueArrayByCompositeKey(undefined, ['id'])).toBe(false);
    expect(validateArrayItems(null, () => true)).toBe(false);
    expect(validateArrayLimits(null, { min: 1 })).toBe(false);
    expect(validateNestedUniqueness(null)).toBe(false);
    expect(validateNestedUniqueness([null])).toBe(false);
    expect(validateArrayReferences(null, ['a'])).toBe(false);
    expect(validateArrayReferences(['a'], null)).toBe(false);
    expect(validateArrayDependencies(undefined, () => true)).toBe(false);
    expect(findDuplicateIndexes(null)).toEqual([]);
    expect(findDuplicateIndexes(undefined)).toEqual([]);
    expect(findInvalidIndexes(null, () => true)).toEqual([]);
    expect(validateUniqueReferences(null)).toBe(false);
    expect(uniqueStrings(null)).toBe(false);
    expect(uniqueStrings(undefined)).toBe(false);
    expect(uniqueStringsNormalized(null)).toBe(false);
    expect(uniqueStringsNormalized([null, 'a'])).toBe(true);
  });

  test('reference helpers reject null and undefined values and containers', () => {
    expect(requireExistingReference(null, ['a'])).toBe(false);
    expect(requireExistingReference('a', null)).toBe(false);
    expect(requireExistingReference('a', undefined)).toBe(false);
    expect(requireExistingReference('a', new Set(['a']))).toBe(true);
    expect(validateReferenceOwnership(null, 'classId', 'c1')).toBe(false);
    expect(validateReferenceOwnership(undefined, 'classId', 'c1')).toBe(false);
    expect(validateParentChildRelationship(null, { id: 'p1' })).toBe(false);
    expect(validateParentChildRelationship({ parentId: 'p1' }, null)).toBe(false);
    expect(validateParentChildRelationship({ parentId: null }, { id: 'p1' })).toBe(false);
  });

  test('numeric and date helpers reject wrong types, NaN and Infinity', () => {
    expect(validateMinMax(null, 5)).toBe(false);
    expect(validateMinMax(1, undefined)).toBe(false);
    expect(validateMinMax(Number.NaN, 5)).toBe(false);
    expect(validateMinMax(1, Number.POSITIVE_INFINITY)).toBe(false);
    expect(validatePositiveNumber(null)).toBe(false);
    expect(validatePositiveNumber(undefined)).toBe(false);
    expect(validatePositiveNumber('5')).toBe(false);
    expect(validatePositiveNumber(Number.NaN)).toBe(false);
    expect(validatePositiveNumber(Number.POSITIVE_INFINITY)).toBe(false);
    expect(validatePercentageTotal(null)).toBe(false);
    expect(validatePercentageTotal([null, 50])).toBe(false);
    expect(validatePercentageTotal([Number.NaN, 100])).toBe(false);
    expect(validatePercentageTotal([Number.POSITIVE_INFINITY])).toBe(false);
    expect(validateWeightTotal(undefined)).toBe(false);
    expect(validateOrderedNumbers(null)).toBe(false);
    expect(validateOrderedNumbers([1, null, 3])).toBe(false);
    expect(validateOrderedNumbers([1, Number.NaN])).toBe(false);
    expect(validateFutureDate(null, '2026-01-01')).toBe(false);
    expect(validateFutureDate(undefined, '2026-01-01')).toBe(false);
    expect(validateFutureDate(42, '2026-01-01')).toBe(false);
    expect(validatePastDate({}, '2026-01-01')).toBe(false);
    expect(validatePastDate([], '2026-01-01')).toBe(false);
    expect(validateDateRange(null, END)).toBe(true);
    expect(validateDateRange(START, undefined)).toBe(true);
    expect(validateDateRange('not-a-date', END)).toBe(false);
  });

  test('string helpers reject non-string input', () => {
    expect(validateNonEmptyString(null)).toBe(false);
    expect(validateNonEmptyString(undefined)).toBe(false);
    expect(validateNonEmptyString(42)).toBe(false);
    expect(validateNonEmptyString({})).toBe(false);
    expect(validateSlug(null)).toBe(false);
    expect(validateSlug(undefined)).toBe(false);
    expect(validateSlug(42)).toBe(false);
    expect(validateCode(true)).toBe(false);
    expect(validateCode([])).toBe(false);
    expect(validateStringLength(null, 1, 5)).toBe(false);
    expect(validateStringLength(undefined, 1, 5)).toBe(false);
    expect(validateStringLength(42, 1, 5)).toBe(false);
    expect(uniqueCsvList(null)).toBe(false);
    expect(uniqueCsvList(42)).toBe(false);
    expect(uniqueCsvList({})).toBe(false);
    expect(uniqueCsvList([])).toBe(false);
  });

  test('percentage and ordered number helpers handle edge values', () => {
    expect(validatePercentageTotal([0])).toBe(false);
    expect(validatePercentageTotal([])).toBe(false);
    expect(validatePercentageTotal([100.005])).toBe(true);
    expect(validatePercentageTotal([100.02])).toBe(false);
    expect(validatePercentageTotal([50, 50], 100)).toBe(true);
    expect(validateWeightTotal([50, 50])).toBe(true);
    expect(validateWeightTotal([])).toBe(false);
    expect(validateOrderedNumbers([])).toBe(true);
    expect(validateOrderedNumbers([5])).toBe(true);
    expect(validateOrderedNumbers([3, 2, 1], { strict: true, descending: true })).toBe(true);
    expect(validateOrderedNumbers([1, 2, 2], { strict: true, descending: true })).toBe(false);
    expect(validateOrderedNumbers([0], { strict: true, descending: true })).toBe(true);
  });

  test('uniqueCsvList ignores empty parts and catches case duplicates', () => {
    expect(uniqueCsvList(',,,')).toBe(true);
    expect(uniqueCsvList(' , , ')).toBe(true);
    expect(uniqueCsvList('a,')).toBe(true);
    expect(uniqueCsvList(' ,a')).toBe(true);
    expect(uniqueCsvList('a,,b')).toBe(true);
    expect(uniqueCsvList('a,A')).toBe(false);
    expect(uniqueCsvList('A,a')).toBe(false);
    expect(uniqueCsvList(' ')).toBe(true);
  });

  test('semesterCreateDto rejects endsOn before startsOn', () => {
    expect(semesterCreateDto.safeParse({ ...SEMESTER, startsOn: END, endsOn: START }).success).toBe(
      false,
    );
    expect(semesterCreateDto.safeParse({ ...SEMESTER, startsOn: START, endsOn: END }).success).toBe(
      true,
    );
    expect(semesterCreateDto.safeParse({ ...SEMESTER }).success).toBe(true);
  });

  test('semesterUpdateDto rejects a reversed range and allows null dates', () => {
    expect(semesterUpdateDto.safeParse({ startsOn: END, endsOn: START }).success).toBe(false);
    expect(semesterUpdateDto.safeParse({ startsOn: null, endsOn: null }).success).toBe(true);
    expect(semesterUpdateDto.safeParse({ startsOn: START }).success).toBe(true);
  });
});
