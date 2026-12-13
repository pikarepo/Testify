import type { Id } from 'app-shared';
import { useLocalSearchParams } from 'expo-router';
import { PracticeScreen } from '@/features/practice/practice-screen';

export default function PracticeRoute() {
  const { subjectId } = useLocalSearchParams<{ subjectId?: Id }>();
  return (
    // Tabs stay mounted, so a new subject param must remount the screen for the
    // preselection to apply instead of reusing the previous setup state.
    <PracticeScreen key={subjectId ?? ''} initialSubjectId={subjectId} />
  );
}
