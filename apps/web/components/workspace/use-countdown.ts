'use client';

import { useEffect, useState } from 'react';

/**
 * Counts down to a server-provided expiry. The countdown must tick once
 * before it can trigger an auto-submit, so `ready` starts false.
 */
export function useCountdown(enabled: boolean, expiresAt: string | null) {
  const [remaining, setRemaining] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled || !expiresAt) return;
    const expires = new Date(expiresAt).getTime();
    const tick = () => {
      setRemaining(Math.max(0, (expires - Date.now()) / 1000));
      setReady(true);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [enabled, expiresAt]);

  return { remaining, ready };
}
