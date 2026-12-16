export function readConcurrencyLimit(defaultLimit = 5): number {
  const raw = process.env.SECURITY_TEST_CONCURRENCY?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : defaultLimit;

  if (!Number.isFinite(parsed) || parsed < 1) {
    return defaultLimit;
  }

  return Math.min(parsed, 20);
}

export async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  limit = readConcurrencyLimit(),
): Promise<T[]> {
  const results: T[] = new Array<T>(tasks.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < tasks.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      const task = tasks[currentIndex];

      if (task) {
        results[currentIndex] = await task();
      }
    }
  }

  const workerCount = Math.min(limit, tasks.length);
  const workers: Array<Promise<void>> = [];

  for (let index = 0; index < workerCount; index += 1) {
    workers.push(worker());
  }

  await Promise.all(workers);
  return results;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
