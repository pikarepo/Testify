export class CleanupRegistry {
  private readonly tasks: Array<() => Promise<void>> = [];

  add(task: () => Promise<void>): void {
    this.tasks.push(task);
  }

  async run(): Promise<void> {
    const errors: string[] = [];

    while (this.tasks.length > 0) {
      const task = this.tasks.pop();

      if (!task) {
        continue;
      }

      try {
        await task();
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    if (errors.length > 0) {
      throw new Error(`Cleanup failed: ${errors.join('; ')}`);
    }
  }
}
