import { useLocalSearchParams } from 'expo-router';
import { TestScreen } from '@/features/test/test-screen';

export default function TestRoute() {
  const { assignmentId, count } = useLocalSearchParams<{ assignmentId?: string; count?: string }>();
  const parsedCount = Number(count);

  return (
    <TestScreen
      initialAssignmentId={assignmentId}
      initialCount={Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : undefined}
    />
  );
}
