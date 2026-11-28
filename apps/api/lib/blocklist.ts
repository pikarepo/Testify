let checker: ((userId: string) => boolean) | null = null;

/** Wired once by the composition root. */
export function configureBlocklistChecker(next: (userId: string) => boolean): void {
  checker = next;
}

export function isUserBlocked(userId: string): boolean {
  return checker?.(userId) ?? false;
}
