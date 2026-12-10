import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Card } from '@/components/ui/card';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import type { LegalDocument } from '@/lib/legal';

/** Scrollable Terms / Privacy page with a back button (Android-first-page links push here). */
export function LegalScreen({ document }: { document: LegalDocument }) {
  const router = useRouter();

  return (
    <Screen>
      <ScreenHeader title={document.title} onBack={() => router.back()} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-16 pt-1"
      >
        <Card className="p-5">
          <AppText variant="caption">Last updated: {document.updated}</AppText>
          <AppText className="mt-3 leading-6">{document.intro}</AppText>
          {document.sections.map((section) => (
            <View key={section.heading} className="mt-5">
              <AppText variant="heading">{section.heading}</AppText>
              {(section.paragraphs ?? []).map((paragraph) => (
                <AppText key={paragraph} variant="caption" className="mt-2 leading-5">
                  {paragraph}
                </AppText>
              ))}
              {(section.bullets ?? []).map((bullet) => (
                <View key={bullet} className="mt-1.5 flex-row gap-2">
                  <AppText variant="caption" className="leading-5">
                    •
                  </AppText>
                  <AppText variant="caption" className="flex-1 leading-5">
                    {bullet}
                  </AppText>
                </View>
              ))}
            </View>
          ))}
        </Card>
      </ScrollView>
    </Screen>
  );
}
