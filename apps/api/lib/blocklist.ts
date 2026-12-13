import type { Id } from 'app-shared';

let checker: ((userId: Id) => boolean) | null = null;

/** Wired once by the composition root. */
export function configureBlocklistChecker(next: (userId: Id) => boolean): void {
  checker = next;
}

export function isUserBlocked(userId: Id): boolean {
  return checker?.(userId) ?? false;
}
