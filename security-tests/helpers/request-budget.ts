type BudgetSnapshot = {
  httpRequests: number;
  retries: number;
  failedConnections: number;
  throttledRequests: number;
  maxRequests: number;
};

export class RequestBudget {
  private httpRequests = 0;
  private retries = 0;
  private failedConnections = 0;
  private throttledRequests = 0;
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(
    private readonly maxRequests: number,
    private readonly maxConcurrent: number,
    private readonly delayMs: number,
  ) {}

  snapshot(): BudgetSnapshot {
    return {
      httpRequests: this.httpRequests,
      retries: this.retries,
      failedConnections: this.failedConnections,
      throttledRequests: this.throttledRequests,
      maxRequests: this.maxRequests,
    };
  }

  async schedule<T>(work: () => Promise<T>): Promise<T> {
    await this.acquireSlot();
    try {
      return await work();
    } finally {
      this.releaseSlot();
    }
  }

  reserveRequest(): void {
    if (this.httpRequests >= this.maxRequests) {
      throw new Error(
        `Request budget exceeded (${this.maxRequests}). Used ${this.httpRequests} requests.`,
      );
    }

    this.httpRequests += 1;
  }

  markRetry(): void {
    this.retries += 1;
  }

  markFailedConnection(): void {
    this.failedConnections += 1;
  }

  markThrottled(): void {
    this.throttledRequests += 1;
  }

  private async acquireSlot(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return;
    }

    await new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
    this.active += 1;
  }

  private releaseSlot(): void {
    this.active = Math.max(0, this.active - 1);

    if (this.delayMs > 0) {
      // Simple pacing: delay before allowing the next queued request.
      setTimeout(() => this.releaseNext(), this.delayMs);
      return;
    }

    this.releaseNext();
  }

  private releaseNext(): void {
    const next = this.queue.shift();
    if (next) {
      next();
    }
  }
}
