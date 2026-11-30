export * from './attempt.hook';
export * from './attempt.service';

// Explicit contract exports keep attempt hooks/types discoverable from the module root.
export {
  ATTEMPT_QUERY_KEY,
  useAbandonAttempt,
  useActiveAttempt,
  useAttemptDetail,
  useMyAttempts,
  useSaveProgress,
  useStartAttempt,
  useSubmitAttempt,
} from './attempt.hook';
export { parseStartAttemptInput } from './attempt.service';
export type {
  AttemptDetail,
  SavedProgress,
  StartAttemptInput,
  StartedAttempt,
  StartedQuestion,
  SubmittedAttempt,
} from './attempt.service';
