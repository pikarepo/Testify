export function uniqueArray<T>(items: readonly T[] | null | undefined): boolean {
  if (!Array.isArray(items)) return false;
  return new Set(items).size === items.length;
}

export function uniqueArrayBy<T>(
  items: readonly T[] | null | undefined,
  selector: (item: T) => unknown,
): boolean {
  if (!Array.isArray(items)) return false;
  const keys = items.map((item) => selector(item));
  return new Set(keys).size === keys.length;
}

export function uniqueArrayByKey<T extends object>(
  items: readonly T[] | null | undefined,
  keys: readonly string[],
): boolean {
  if (!Array.isArray(items)) return false;
  const compositeKeys = items.map((item) =>
    JSON.stringify(keys.map((key) => (item as Record<string, unknown>)[key] ?? null)),
  );
  return new Set(compositeKeys).size === compositeKeys.length;
}

export function uniqueArrayByCompositeKey<T extends object>(
  items: readonly T[] | null | undefined,
  keys: readonly string[],
): boolean {
  return uniqueArrayByKey(items, keys);
}

export function findDuplicateIndexes<T>(
  items: readonly T[] | null | undefined,
  selector: (item: T) => unknown = (item) => item,
): number[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<unknown>();
  const indexes: number[] = [];
  items.forEach((item, index) => {
    const key = selector(item);
    if (seen.has(key)) {
      indexes.push(index);
    } else {
      seen.add(key);
    }
  });
  return indexes;
}

export function findInvalidIndexes<T>(
  items: readonly T[] | null | undefined,
  predicate: (item: T, index: number) => boolean,
): number[] {
  if (!Array.isArray(items)) return [];
  const indexes: number[] = [];
  items.forEach((item, index) => {
    if (!predicate(item, index)) indexes.push(index);
  });
  return indexes;
}

export function validateArrayItems<T>(
  items: readonly T[] | null | undefined,
  predicate: (item: T, index: number) => boolean,
): boolean {
  if (!Array.isArray(items)) return false;
  return items.every((item, index) => predicate(item, index));
}

export function validateArrayLimits<T>(
  items: readonly T[] | null | undefined,
  limits: { min?: number; max?: number },
): boolean {
  if (!Array.isArray(items)) return false;
  if (limits.min !== undefined && items.length < limits.min) return false;
  if (limits.max !== undefined && items.length > limits.max) return false;
  return true;
}

export function validateNestedUniqueness<T>(
  groups: readonly (readonly T[] | null | undefined)[] | null | undefined,
  selector?: (item: T) => unknown,
): boolean {
  if (!Array.isArray(groups)) return false;
  const keyOf = selector ?? ((item: T) => item);
  return groups.every((group) => {
    if (!Array.isArray(group)) return false;
    const keys = group.map((item) => keyOf(item));
    return new Set(keys).size === keys.length;
  });
}

export function validateArrayReferences<T>(
  values: readonly T[] | null | undefined,
  allowed: readonly T[] | ReadonlySet<T> | null | undefined,
): boolean {
  if (!Array.isArray(values)) return false;
  if (!Array.isArray(allowed) && !(allowed instanceof Set)) return false;
  const allowedSet = allowed instanceof Set ? allowed : new Set(allowed);
  return values.every((value) => allowedSet.has(value));
}

export function validateArrayDependencies<T>(
  items: readonly T[] | null | undefined,
  check: (item: T, index: number) => boolean,
): boolean {
  if (!Array.isArray(items)) return false;
  return items.every((item, index) => check(item, index));
}
