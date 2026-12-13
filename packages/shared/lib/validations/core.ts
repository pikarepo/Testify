export type ProvidedChecker = (value: unknown) => boolean;

export const isProvided: ProvidedChecker = (value) => value !== undefined;

function fieldValue(input: unknown, field: string): unknown {
  if (input === null || input === undefined || typeof input !== 'object') return undefined;
  return (input as Record<string, unknown>)[field];
}

function provided(input: unknown, field: string, checker: ProvidedChecker): boolean {
  return checker(fieldValue(input, field));
}

export function requireAtLeastOne(
  input: unknown,
  fields: readonly string[],
  checker: ProvidedChecker = isProvided,
): boolean {
  return fields.some((field) => provided(input, field, checker));
}

export function hasAtLeastOneField(input: unknown): boolean {
  if (input === null || input === undefined || typeof input !== 'object') return false;
  return Object.keys(input).some((field) => provided(input, field, isProvided));
}

export function requireAllOrNone(
  input: unknown,
  fields: readonly string[],
  checker: ProvidedChecker = isProvided,
): boolean {
  const providedFlags = fields.map((field) => provided(input, field, checker));
  return providedFlags.every(Boolean) || providedFlags.every((flag) => !flag);
}

export function requireOneOfGroups(
  input: unknown,
  groups: readonly (readonly string[])[],
  checker: ProvidedChecker = isProvided,
): boolean {
  return groups.some((group) => group.every((field) => provided(input, field, checker)));
}

export type ConditionalFieldsOptions<T extends object> = {
  when?: (input: T) => boolean;
  whenField?: string;
  whenValue?: unknown;
  requires: readonly string[];
  isProvided?: ProvidedChecker;
};

export function validateConditionalFields<T extends object>(
  input: T | null | undefined,
  options: ConditionalFieldsOptions<T>,
): boolean {
  if (input === null || input === undefined || typeof input !== 'object') return false;
  const checker = options.isProvided ?? isProvided;
  let condition: boolean;
  if (options.when) {
    condition = options.when(input);
  } else if (options.whenField !== undefined) {
    condition =
      options.whenValue === undefined
        ? provided(input, options.whenField, checker)
        : fieldValue(input, options.whenField) === options.whenValue;
  } else {
    throw new TypeError('validateConditionalFields needs a when predicate or a whenField');
  }
  if (!condition) return true;
  return options.requires.every((field) => provided(input, field, checker));
}

export type CrossFieldRule<T extends object> = {
  check: (input: T) => boolean;
};

export function validateCrossFields<T extends object>(
  input: T | null | undefined,
  rules: readonly CrossFieldRule<T>[],
): boolean {
  if (input === null || input === undefined || typeof input !== 'object') return false;
  if (!Array.isArray(rules)) return false;
  return rules.every((rule) => rule.check(input));
}

export function validateMinMax(min: unknown, max: unknown): boolean {
  return (
    typeof min === 'number' &&
    typeof max === 'number' &&
    Number.isFinite(min) &&
    Number.isFinite(max) &&
    min <= max
  );
}
