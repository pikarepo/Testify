import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/**
 * Live network state from TanStack Query's online manager, which already
 * listens to browser online/offline events and pauses queries while offline.
 * The server snapshot is `true`: HTML cannot know the network state.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => onlineManager.subscribe(onStoreChange),
    () => onlineManager.isOnline(),
    () => true,
  );
}
