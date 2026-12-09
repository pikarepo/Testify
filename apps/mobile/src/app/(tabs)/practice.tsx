import { useLocalSearchParams } from 'expo-router';
import { PracticeScreen } from '@/features/practice/practice-screen';

export default function PracticeRoute() {
  const { subjectId } = useLocalSearchParams<{ subjectId?: string }>();
  return <PracticeScreen initialSubjectId={subjectId} />;
}
