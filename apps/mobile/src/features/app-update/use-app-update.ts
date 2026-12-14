import { useSyncExternalStore } from 'react';
import { type AppUpdateState, getAppUpdateState, subscribeAppUpdate } from './app-update-manager';

/** Reactive view of the update manager state for Settings and the banner. */
export function useAppUpdate(): AppUpdateState {
  return useSyncExternalStore(subscribeAppUpdate, getAppUpdateState, getAppUpdateState);
}
