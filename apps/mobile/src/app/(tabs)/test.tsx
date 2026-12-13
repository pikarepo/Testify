import type { Id } from 'app-shared';
import { useLocalSearchParams } from 'expo-router';
import { TestScreen } from '@/features/test/test-screen';

export default function TestRoute() {
  const { assignmentId, count } = useLocalSearchParams<{ assignmentId?: Id; count?: string }>();
  const parsedCount = Number(count);

  return (
    <TestScreen
      // Tabs stay mounted, so new params must remount the screen; otherwise the
      // setup state from a previous visit (including "not an assignment")
      // survives and an assignment start opens the wrong flow.
      key={`${assignmentId ?? ''}:${count ?? ''}`}
      initialAssignmentId={assignmentId}
      initialCount={Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : undefined}
    />
  );
}
