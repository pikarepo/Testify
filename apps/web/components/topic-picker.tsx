"use client";

import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  groupTopicsByChapter,
  resolveTopicFilter,
  type TopicMode,
  type TopicOption,
} from "@/lib/topics";
import { cn } from "@/lib/utils";

interface TopicPickerProps {
  topics: TopicOption[];
  selected: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  mode: TopicMode;
}

export function TopicPicker({
  topics,
  selected,
  onToggle,
  onSelectAll,
  mode,
}: TopicPickerProps) {
  const groups = groupTopicsByChapter(topics);
  const filter = resolveTopicFilter(
    selected,
    topics.map((topic) => topic.id),
    mode,
  );
  const activeIds = new Set(
    filter.isAll ? topics.map((topic) => topic.id) : (filter.ids ?? []),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted p-2.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {filter.isAll
            ? "All topics are ticked for one mixed set. Tap a topic to focus on it."
            : `${filter.ids?.length ?? 0} topics selected. Tap again to remove.`}
        </p>
        <Button
          size="sm"
          variant={filter.isAll ? "default" : "outline"}
          aria-pressed={filter.isAll}
          onClick={onSelectAll}
          className="w-full shrink-0 sm:w-auto"
        >
          {filter.isAll && <Check />}
          All topics (mixed)
        </Button>
      </div>

      {filter.error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive-soft p-2.5 text-xs text-destructive"
        >
          {filter.error}
        </p>
      )}

      {groups.length === 0 ? (
        <p className="rounded-lg border border-border p-4 text-center text-xs text-muted-foreground">
          No topics are available for this selection yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {groups.map((group) => (
            <section
              key={group.chapter}
              className="rounded-lg border border-border bg-card p-2.5"
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <h4 className="min-w-0 text-[11px] font-semibold uppercase leading-snug tracking-wide text-muted-foreground">
                  {group.chapter}
                </h4>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {group.topics.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                {group.topics.map((topic) => {
                  const active = activeIds.has(topic.id);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={`${topic.topicName}${topic.questionCount === undefined ? "" : `, ${topic.questionCount} questions`}`}
                      title={topic.name}
                      onClick={() => onToggle(topic.id)}
                      className={cn(
                        "flex min-h-11 items-start gap-1.5 rounded-md border px-2 py-2 text-left transition-colors",
                        active
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border hover:bg-muted",
                      )}
                    >
                      <span className="min-w-0 flex-1 break-words text-[11px] font-medium leading-snug">
                        {topic.topicName}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 grid size-3.5 shrink-0 place-items-center rounded border",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input",
                        )}
                      >
                        {active && <Check className="size-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
