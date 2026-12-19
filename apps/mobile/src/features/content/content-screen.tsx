import { Ionicons } from '@expo/vector-icons';
import { useSubjectTree } from 'app-frontend';
import type { ChapterContent } from 'app-shared';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/input';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function iconFor(kind: ChapterContent['kind']): IconName {
  if (kind === 'pdf') return 'document-text-outline';
  if (kind === 'image') return 'image-outline';
  if (kind === 'zip') return 'archive-outline';
  if (kind === 'note') return 'reader-outline';
  return 'link-outline';
}

function formatSize(bytes: number | null): string {
  if (!bytes || bytes < 1024) return bytes ? `${bytes} B` : '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Study content: notes, slides and links uploaded for each chapter of the
 * verified class.
 *
 * The API hands out one-hour signed URLs for uploaded files, so the device
 * opens them in the system browser instead of proxying bytes through the app.
 * Nothing is downloaded into the app's own storage.
 */
export function ContentScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { access, subjects, loadingSubjects, currentMidtermName } = useWorkspaceScope();

  const [subjectId, setSubjectId] = useState('');
  const [query, setQuery] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const selectedSubjectId = subjectId || subjects[0]?.id || '';
  const tree = useSubjectTree(selectedSubjectId || undefined, Boolean(selectedSubjectId));

  const chapters = useMemo(() => tree.data?.chapters ?? [], [tree.data]);
  const needle = query.trim().toLowerCase();
  const visibleChapters = useMemo(
    () =>
      chapters.filter(
        (chapter) =>
          !needle ||
          chapter.title.toLowerCase().includes(needle) ||
          chapter.topics.some((topic) => topic.title.toLowerCase().includes(needle)),
      ),
    [chapters, needle],
  );
  const withFiles = chapters.filter((chapter) => chapter.contents.length > 0).length;

  function renderContent(content: ChapterContent) {
    const busy = openingId === content.id;
    const size = formatSize(content.sizeBytes);
    return (
      <Pressable
        key={content.id}
        accessibilityRole="button"
        accessibilityLabel={`Open ${content.title}`}
        disabled={busy}
        onPress={() => void open(content)}
        className="min-h-11 flex-row items-center gap-2 rounded-lg bg-surface-muted px-2.5 py-2 active:opacity-70"
      >
        <Ionicons name={iconFor(content.kind)} size={15} color={colors.primary} />
        <AppText className="flex-1 text-xs font-medium" numberOfLines={1}>
          {content.title}
        </AppText>
        {size ? (
          <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>
            {size}
          </AppText>
        ) : null}
        <Ionicons
          name={busy ? 'hourglass-outline' : 'open-outline'}
          size={13}
          color={colors.mutedForeground}
        />
      </Pressable>
    );
  }

  const open = async (content: ChapterContent) => {
    if (!content.url) {
      setError('This file is not available right now. Ask your instructor.');
      return;
    }
    setOpeningId(content.id);
    setError('');
    try {
      await WebBrowser.openBrowserAsync(content.url);
    } catch {
      setError('Could not open this file. Check your connection and try again.');
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Study content"
        subtitle={`Notes, slides and links · ${currentMidtermName}`}
        onBack={() => router.back()}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-16 pt-1"
        keyboardShouldPersistTaps="handled"
      >
        <Card className="p-4">
          <AppText variant="label">Subject</AppText>
          {loadingSubjects ? (
            <Skeleton className="mt-2 h-11" />
          ) : subjects.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="book-outline" size={22} color={colors.mutedForeground} />}
              title="No subjects yet"
              description="Your class has no published subjects."
            />
          ) : (
            <View className="mt-2 flex-row flex-wrap gap-2">
              {subjects.map((subject) => (
                <Chip
                  key={subject.id}
                  label={subject.name}
                  selected={selectedSubjectId === subject.id}
                  onPress={() => {
                    setSubjectId(subject.id);
                    setError('');
                  }}
                />
              ))}
            </View>
          )}
        </Card>

        <Field
          label="Search"
          value={query}
          onChangeText={setQuery}
          placeholder="Chapter or topic"
          autoCorrect={false}
          returnKeyType="search"
        />

        <Card className="p-4">
          <View className="flex-row items-center justify-between">
            <AppText variant="heading">{tree.data?.subject.name ?? 'Chapters'}</AppText>
            <Badge label={`${withFiles} with files`} tone={withFiles ? 'primary' : 'neutral'} />
          </View>
          <AppText variant="caption" className="mt-1">
            {chapters.length} chapter{chapters.length === 1 ? '' : 's'} in this subject.
          </AppText>

          {tree.isLoading ? (
            <View className="mt-3 gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </View>
          ) : tree.isError ? (
            <ErrorState
              title="Could not load this content"
              description="Check your connection and try again."
              action={
                <AppText
                  className="text-sm font-semibold text-primary"
                  onPress={() => void tree.refetch()}
                >
                  Try again
                </AppText>
              }
            />
          ) : visibleChapters.length === 0 ? (
            <EmptyState
              icon={
                <Ionicons name="folder-open-outline" size={22} color={colors.mutedForeground} />
              }
              title={needle ? 'No chapters match that search' : 'No chapters in this subject yet'}
              description={needle ? 'Try a different word.' : undefined}
              action={
                needle ? (
                  <AppText
                    className="text-sm font-semibold text-primary"
                    onPress={() => setQuery('')}
                    suppressHighlighting
                  >
                    Clear search
                  </AppText>
                ) : undefined
              }
            />
          ) : (
            <View className="mt-3 gap-3">
              {visibleChapters.map((chapter) => (
                <View key={chapter.id} className="rounded-xl border border-border bg-surface p-3">
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1">
                      <AppText className="text-sm font-semibold" numberOfLines={2}>
                        {chapter.title}
                      </AppText>
                      {chapter.description ? (
                        <AppText variant="caption" className="mt-0.5" numberOfLines={2}>
                          {chapter.description}
                        </AppText>
                      ) : null}
                    </View>
                    <Badge
                      label={
                        chapter.contents.length
                          ? `${chapter.contents.length} file${chapter.contents.length === 1 ? '' : 's'}`
                          : 'No files'
                      }
                      tone={chapter.contents.length ? 'primary' : 'neutral'}
                    />
                  </View>

                  {chapter.contents.length > 0 ? (
                    <View className="mt-2.5 gap-2">
                      {(chapter.folders ?? []).map((folder) => {
                        const items = chapter.contents.filter(
                          (content) => content.folderId === folder.id,
                        );
                        return (
                          <View
                            key={folder.id}
                            className="rounded-lg border border-border bg-surface-muted/40 p-2"
                          >
                            <View className="flex-row items-center gap-1.5">
                              <Ionicons name="folder-outline" size={14} color={colors.primary} />
                              <AppText className="flex-1 text-xs font-semibold" numberOfLines={1}>
                                {folder.name}
                              </AppText>
                              <AppText variant="caption">{items.length}</AppText>
                            </View>
                            {items.length > 0 ? (
                              <View className="mt-1.5 gap-1.5">
                                {items.map((content) => renderContent(content))}
                              </View>
                            ) : (
                              <AppText variant="caption" className="mt-1">
                                No files in this folder.
                              </AppText>
                            )}
                          </View>
                        );
                      })}
                      {chapter.contents
                        .filter((content) => !content.folderId)
                        .map((content) => renderContent(content))}
                    </View>
                  ) : (
                    <AppText variant="caption" className="mt-2">
                      No files for this chapter.
                    </AppText>
                  )}

                  {chapter.topics.length > 0 ? (
                    <View className="mt-2.5 flex-row flex-wrap gap-1.5 border-t border-border pt-2.5">
                      {chapter.topics.slice(0, 6).map((topic) => (
                        <Badge key={topic.id} label={topic.title} tone="neutral" />
                      ))}
                      {chapter.topics.length > 6 ? (
                        <Badge label={`+${chapter.topics.length - 6}`} tone="neutral" />
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </Card>

        {error ? (
          <AppText
            selectable
            className="rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive"
          >
            {error}
          </AppText>
        ) : null}

        <AppText variant="caption" className="px-1 leading-5">
          Files open in your browser through short-lived links, so downloads stay private to your
          class.
          {access.isGuest
            ? ' Ask your instructor for an account to keep progress across devices.'
            : ''}
        </AppText>
      </ScrollView>
    </Screen>
  );
}
