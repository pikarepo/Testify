function toTime(value: unknown): number | null {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isNaN(time) ? null : time;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const time = Date.parse(value);
    return Number.isNaN(time) ? null : time;
  }
  return null;
}

export function validateDateRange(
  start: unknown,
  end: unknown,
  options: { allowEqual?: boolean } = {},
): boolean {
  if (start === undefined || start === null || end === undefined || end === null) return true;
  const startTime = toTime(start);
  const endTime = toTime(end);
  if (startTime === null || endTime === null) return false;
  return options.allowEqual ? startTime <= endTime : startTime < endTime;
}

export function validateFutureDate(
  value: unknown,
  now: Date | string | number = new Date(),
): boolean {
  const time = toTime(value);
  const nowTime = toTime(now);
  if (time === null || nowTime === null) return false;
  return time > nowTime;
}

export function validatePastDate(
  value: unknown,
  now: Date | string | number = new Date(),
): boolean {
  const time = toTime(value);
  const nowTime = toTime(now);
  if (time === null || nowTime === null) return false;
  return time < nowTime;
}

export function validatePositiveNumber(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function validatePercentageTotal(
  values: readonly unknown[] | null | undefined,
  total = 100,
  tolerance = 0.01,
): boolean {
  if (!Array.isArray(values)) return false;
  if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    return false;
  }
  const sum = values.reduce((running, value) => running + value, 0);
  return Math.abs(sum - total) <= tolerance;
}

export function validateWeightTotal(
  values: readonly unknown[] | null | undefined,
  total = 100,
  tolerance = 0.01,
): boolean {
  return validatePercentageTotal(values, total, tolerance);
}

export function validateOrderedNumbers(
  values: readonly unknown[] | null | undefined,
  options: { strict?: boolean; descending?: boolean } = {},
): boolean {
  if (!Array.isArray(values)) return false;
  if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    return false;
  }
  for (let index = 1; index < values.length; index += 1) {
    const previous = values[index - 1] as number;
    const current = values[index] as number;
    if (options.descending) {
      if (options.strict ? current >= previous : current > previous) return false;
    } else if (options.strict ? current <= previous : current < previous) {
      return false;
    }
  }
  return true;
}
