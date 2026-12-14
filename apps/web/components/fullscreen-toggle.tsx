'use client';

import { Maximize, Minimize } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';

function subscribeNoop(): () => void {
  return () => undefined;
}

function getSupportedSnapshot(): boolean {
  return (
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === 'function'
  );
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Full-screen toggle for the site header. Uses the standard Fullscreen API
 * where the browser offers it (desktop browsers and Android Chrome). Where
 * it is not offered (for example iPhone Safari) the button is not shown.
 * The server snapshot is false, so the first client render matches the
 * server HTML and then updates — no hydration mismatch.
 */
export function FullscreenToggle() {
  const supported = useSyncExternalStore(subscribeNoop, getSupportedSnapshot, getServerSnapshot);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!supported) return;

    const sync = () => setIsFullscreen(document.fullscreenElement !== null);
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [supported]);

  if (!supported) return null;

  const toggle = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

  const label = isFullscreen ? 'Exit full screen' : 'Enter full screen';

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      aria-pressed={isFullscreen}
      aria-label={label}
      title={label}
    >
      {isFullscreen ? <Minimize /> : <Maximize />}
    </Button>
  );
}
