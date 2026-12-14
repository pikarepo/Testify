'use client';

import { useOnlineStatus } from 'app-frontend';

/**
 * States the network condition instead of letting failed requests look like
 * empty data. Cached pages stay readable; nothing claims to be synchronized.
 */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-xs font-medium text-warning"
    >
      You are offline. Saved pages stay visible, but new answers and changes will not save until the
      connection returns.
    </div>
  );
}
