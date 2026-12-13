import { uniqueArray } from './array';
import { isProvided, type ProvidedChecker } from './core';

type AnyRecord = Readonly<Record<string, unknown>>;

export function requireExistingReference<T>(
  value: T | null | undefined,
  allowed: readonly T[] | ReadonlySet<T> | null | undefined,
): boolean {
  if (value === undefined || value === null) return false;
  if (!Array.isArray(allowed) && !(allowed instanceof Set)) return false;
  const allowedSet = allowed instanceof Set ? allowed : new Set(allowed);
  return allowedSet.has(value);
}

export function validateUniqueReferences(values: readonly unknown[] | null | undefined): boolean {
  return uniqueArray(values);
}

export function validateReferenceOwnership(
  record: AnyRecord | null | undefined,
  parentField: string,
  expectedParentId: unknown,
): boolean {
  if (!record) return false;
  return record[parentField] === expectedParentId;
}

export function validateParentChildRelationship(
  child: AnyRecord | null | undefined,
  parent: AnyRecord | null | undefined,
  options: { foreignKey?: string; primaryKey?: string } = {},
): boolean {
  if (!child || !parent) return false;
  const foreignKey = options.foreignKey ?? 'parentId';
  const primaryKey = options.primaryKey ?? 'id';
  const parentReference = child[foreignKey];
  if (parentReference === undefined || parentReference === null) return false;
  return parentReference === parent[primaryKey];
}

export function validateMutuallyExclusive(
  input: unknown,
  fields: readonly string[],
  options: { isProvided?: ProvidedChecker } = {},
): boolean {
  if (input === null || input === undefined) return false;
  const checker = options.isProvided ?? isProvided;
  const providedCount = fields.filter((field) =>
    checker((input as Record<string, unknown>)[field]),
  ).length;
  return providedCount <= 1;
}

export function validateRequiredDependencies(
  input: unknown,
  dependencies: Readonly<Record<string, readonly string[]>>,
  checker: ProvidedChecker = isProvided,
): boolean {
  if (input === null || input === undefined) return false;
  if (dependencies === null || dependencies === undefined || typeof dependencies !== 'object')
    return false;
  const record = input as Record<string, unknown>;
  return Object.entries(dependencies).every(([field, requiredFields]) => {
    if (!checker(record[field])) return true;
    return requiredFields.every((requiredField) => checker(record[requiredField]));
  });
}
