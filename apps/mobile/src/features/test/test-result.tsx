import { Ionicons } from '@expo/vector-icons';
import type { SubmittedAttempt } from 'app-frontend';
import { ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar, toneForPercentage } from '@/components/ui/progress';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatDuration, formatPercent } from '@/lib/format';

export function TestResult({ grade, onReset }: { grade: SubmittedAttempt; onReset: () => void }) {
  const colors = useThemeColors();
  const tone = toneForPercentage(grade.percentage);

  return (
    <Screen>
      <ScreenHeader title="Test submitted" subtitle="Your score is recorded." />
      <ScrollView contentContainerClassName="gap-3 px-4 pb-28 pt-1">
        <Card className="items-center p-6">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
            <Ionicons name="trophy" size={28} color={colors.primary} />
          </View>
          <AppText className="mt-3 text-4xl font-semibold">
            {formatPercent(grade.percentage)}
          </AppText>
          <AppText variant="caption" className="mt-1">
            {grade.correctCount} correct · {grade.wrongCount} wrong · {grade.unansweredCount}{' '}
            unanswered
          </AppText>
          <View className="mt-4 w-full">
            <ProgressBar value={grade.percentage} tone={tone} />
          </View>
          <View className="mt-4 flex-row gap-4">
            <AppText variant="caption">Duration {formatDuration(grade.durationSeconds)}</AppText>
            {grade.pendingReviewCount > 0 ? (
              <Badge label={`${grade.pendingReviewCount} pending`} tone="warning" />
            ) : null}
          </View>
        </Card>

        {grade.byQuestionKind.length > 0 ? (
          <Card className="p-4">
            <AppText variant="heading">By format</AppText>
            <View className="mt-3 gap-3">
              {grade.byQuestionKind.map((row) => (
                <View key={row.questionKind}>
                  <View className="flex-row items-center justify-between">
                    <AppText className="text-xs capitalize">
                      {row.questionKind.replace('_', ' ')}
                    </AppText>
                    <AppText className="text-xs font-semibold">
                      {formatPercent(row.percentage)}
                    </AppText>
                  </View>
                  <View className="mt-1.5">
                    <ProgressBar value={row.percentage} tone={toneForPercentage(row.percentage)} />
                  </View>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {grade.concepts.length > 0 ? (
          <Card className="p-4">
            <AppText variant="heading">By concept</AppText>
            <View className="mt-3 gap-3">
              {grade.concepts.slice(0, 6).map((row) => (
                <View key={row.categoryId}>
                  <View className="flex-row items-center justify-between gap-2">
                    <AppText className="flex-1 text-xs" numberOfLines={1}>
                      {row.concept}
                    </AppText>
                    <AppText className="text-xs font-semibold">
                      {formatPercent(row.percentage)}
                    </AppText>
                  </View>
                  <View className="mt-1.5">
                    <ProgressBar value={row.percentage} tone={toneForPercentage(row.percentage)} />
                  </View>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        <Card className="p-4">
          <AppText variant="heading">Review</AppText>
          <View className="mt-2 gap-3">
            {grade.responses.map((response) => (
              <View key={`${response.position}-${response.questionId}`} className="gap-1">
                <View className="flex-row items-start gap-2">
                  <Ionicons
                    name={
                      response.gradingStatus === 'pending_review'
                        ? 'time-outline'
                        : response.isCorrect
                          ? 'checkmark-circle'
                          : 'close-circle'
                    }
                    size={16}
                    color={
                      response.gradingStatus === 'pending_review'
                        ? colors.warning
                        : response.isCorrect
                          ? colors.success
                          : colors.destructive
                    }
                  />
                  <AppText className="flex-1 text-xs leading-5">{response.prompt}</AppText>
                </View>
                {!response.isCorrect && response.gradingStatus !== 'pending_review' ? (
                  <AppText variant="caption" className="ml-6" numberOfLines={2}>
                    Correct:{' '}
                    {response.options[response.correctOption] ?? response.expectedAnswer ?? '—'}
                  </AppText>
                ) : null}
              </View>
            ))}
          </View>
        </Card>

        <Button label="Back to tests" size="lg" fullWidth onPress={onReset} />
      </ScrollView>
    </Screen>
  );
}
