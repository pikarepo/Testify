import { useEffect, useState } from 'react';

/**
 * Seconds left until `expiresAt`, ticking once a second while active.
 * `ready` stays false until the first tick so the UI never auto-submits on a
 * zero that only means "not measured yet".
 */
export function useCountdown(active: boolean, expiresAt: string | null) {
  const [remaining, setRemaining] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!active || !expiresAt) return;
    const target = new Date(expiresAt).getTime();
    if (Number.isNaN(target)) return;

    const tick = () => {
      setRemaining(Math.max(0, Math.round((target - Date.now()) / 1000)));
      setReady(true);
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [active, expiresAt]);

  return { remaining, ready };
}
