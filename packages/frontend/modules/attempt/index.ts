export * from './attempt.hook';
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
export type {
  AttemptDetail,
  SavedProgress,
  StartAttemptInput,
  StartedAttempt,
  StartedQuestion,
  SubmittedAttempt,
} from './attempt.service';
export * from './attempt.service';
export { parseStartAttemptInput } from './attempt.service';
