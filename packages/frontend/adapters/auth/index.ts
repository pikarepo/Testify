export * from './auth-adapter.interface';
export * from './auth-adapter.native';
export * from './auth-adapter.registry';
export {
  AUTH_CHANGED_EVENT,
  createWebAuthAdapter,
  DEFAULT_STORAGE_KEY,
  emitAuthChanged,
  subscribeAuthChanged,
} from './auth-adapter.web';
